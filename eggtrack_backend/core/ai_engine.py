"""
AI Engine for EggTrack AI
- Production Forecasting (backtested ensemble)
- Anomaly Detection (Z-score)
- Order vs Forecast Alert
- Forecast actual backfill
"""
import numpy as np
import pandas as pd
from datetime import timedelta
from sklearn.linear_model import LinearRegression
from django.db.models import Sum
from django.utils import timezone

from .alerts_service import check_low_stock, create_alert
from .models import Production, Order, Alert, AIForecast, EGGS_PER_TRAY


def _build_daily_series(end_date=None, days=90):
    end_date = end_date or timezone.now().date()
    start_date = end_date - timedelta(days=days - 1)
    rows = list(
        Production.objects.filter(
            date__range=[start_date, end_date]
        )
        .values('date')
        .annotate(total=Sum('total_eggs'))
        .order_by('date')
    )
    if not rows:
        return pd.Series(dtype=float), end_date

    values = {
        row['date']: float(row['total'] or 0)
        for row in rows
    }
    first_date = min(values)
    index = pd.date_range(start=first_date, end=end_date, freq='D').date
    series = pd.Series(values, dtype=float).reindex(index)
    series = series.interpolate(method='linear', limit_area='inside')
    series = series.ffill().bfill()
    return series, end_date


def _fit_linear(values, target_index):
    window_size = min(len(values), 60)
    window = np.asarray(values[-window_size:], dtype=float)
    offset = len(values) - window_size
    x = np.arange(offset, offset + window_size, dtype=float).reshape(-1, 1)
    model = LinearRegression()
    model.fit(x, window)
    return float(model.predict([[float(target_index)]])[0])


def _predict_candidates(values, target_index):
    values = np.asarray(values, dtype=float)
    recent = values[-min(len(values), 7):]
    seasonal = (
        float(values[target_index - 7])
        if target_index >= 7 and target_index - 7 < len(values)
        else float(recent.mean())
    )
    moving_average = float(recent.mean())
    linear = _fit_linear(values, target_index)
    return {
        'LinearTrend': linear,
        'SeasonalNaive': seasonal,
        'MovingAverage': moving_average,
    }


def _backtest(values):
    n = len(values)
    if n < 4:
        return {}, 0.0, 0.0
    horizon = min(7, max(1, n // 4))
    train_end = n - horizon
    if train_end < 2:
        return {}, 0.0, 0.0

    candidate_errors = {name: [] for name in ('LinearTrend', 'SeasonalNaive', 'MovingAverage')}
    candidate_predictions = []
    actuals = []
    for target_index in range(train_end, n):
        history = values[:train_end]
        predictions = _predict_candidates(history, target_index)
        actual = float(values[target_index])
        actuals.append(actual)
        candidate_predictions.append(predictions)
        for name, prediction in predictions.items():
            candidate_errors[name].append(abs(actual - prediction))

    maes = {
        name: float(np.mean(errors)) if errors else 0.0
        for name, errors in candidate_errors.items()
    }
    weights = {
        name: 1.0 / (mae + 1e-6)
        for name, mae in maes.items()
    }
    total_weight = sum(weights.values()) or 1.0
    normalized_weights = {
        name: weight / total_weight
        for name, weight in weights.items()
    }

    ensemble_abs_errors = []
    ensemble_abs_percent_errors = []
    for actual, predictions in zip(actuals, candidate_predictions):
        ensemble_prediction = sum(
            normalized_weights[name] * predictions[name]
            for name in predictions
        )
        error = abs(actual - ensemble_prediction)
        ensemble_abs_errors.append(error)
        if actual != 0:
            ensemble_abs_percent_errors.append(error / abs(actual) * 100)
        elif error != 0:
            ensemble_abs_percent_errors.append(100.0)
        else:
            ensemble_abs_percent_errors.append(0.0)

    mae = float(np.mean(ensemble_abs_errors)) if ensemble_abs_errors else 0.0
    mape = (
        float(np.mean(ensemble_abs_percent_errors))
        if ensemble_abs_percent_errors
        else 0.0
    )
    return normalized_weights, mae, mape


def predict_tomorrow_production():
    """
    Predict tomorrow's egg production using a backtested ensemble
    of trend, seasonal, and moving-average models.
    """
    series, end_date = _build_daily_series()
    if len(series) < 3:
        return None

    values = series.to_numpy(dtype=float)
    target_date = end_date + timedelta(days=1)
    target_index = len(values)

    weights, backtest_mae, backtest_mape = _backtest(values)
    if not weights:
        weights = {
            'LinearTrend': 1 / 3,
            'SeasonalNaive': 1 / 3,
            'MovingAverage': 1 / 3,
        }

    candidates = _predict_candidates(values, target_index)
    predicted = sum(
        weights[name] * candidates[name]
        for name in candidates
    )
    predicted = max(0.0, predicted)

    confidence = max(0.0, min(1.0, 1.0 - (backtest_mape / 100.0)))
    if not weights:
        confidence = 0.0

    return {
        'date': target_date,
        'predicted_eggs': int(round(predicted)),
        'confidence': round(float(confidence), 2),
        'model_used': 'Ensemble (LinearTrend, SeasonalNaive, MovingAverage)',
        'backtest_mae': round(float(backtest_mae), 2),
        'backtest_mape': round(float(backtest_mape), 2),
        'training_days': int(len(series)),
    }


def backfill_forecast_actuals():
    """Fill actual_eggs for forecasts whose target date has passed"""
    today = timezone.now().date()
    forecasts = list(
        AIForecast.objects.filter(forecasted_date__lte=today)
    )
    if not forecasts:
        return 0

    date_values = list({forecast.forecasted_date for forecast in forecasts})
    rows = (
        Production.objects.filter(date__in=date_values)
        .values('date')
        .annotate(total=Sum('total_eggs'))
    )
    totals = {
        row['date']: int(row['total'] or 0)
        for row in rows
    }

    changed = []
    for forecast in forecasts:
        actual = totals.get(forecast.forecasted_date, 0)
        if forecast.actual_eggs != actual:
            forecast.actual_eggs = actual
            changed.append(forecast)

    if changed:
        AIForecast.objects.bulk_update(changed, ['actual_eggs'])
    return len(changed)


def detect_anomaly():
    """
    Detect anomaly in today's aggregated production using Z-score.
    If today's production is more than 2 standard deviations
    below the recent average, create an alert and notify admins.
    """
    end_date = timezone.now().date()
    start_date = end_date - timedelta(days=14)

    rows = list(
        Production.objects.filter(
            date__range=[start_date, end_date - timedelta(days=1)]
        )
        .values('date')
        .annotate(total=Sum('total_eggs'))
    )

    if len(rows) < 5:
        return None

    today_rows = Production.objects.filter(date=end_date).order_by('-created_at')
    if not today_rows.exists():
        return None

    today_record = today_rows.first()
    today_total = sum(r.total_eggs or 0 for r in today_rows)

    values = np.array([row['total'] or 0 for row in rows], dtype=float)
    mean = float(np.mean(values))
    std = float(np.std(values))

    if std == 0 or mean == 0:
        return None

    z_score = (today_total - mean) / std

    if z_score < -2:
        existing = Alert.objects.filter(
            alert_type='ANOMALY',
            related_production__date=end_date,
        ).exists()

        if not existing:
            drop_percent = ((mean - today_total) / mean) * 100
            create_alert(
                alert_type='ANOMALY',
                severity='CRITICAL',
                title='Production Drop Detected',
                message=(
                    f"Today's production ({today_total}) is {drop_percent:.1f}% below "
                    f'the 14-day average ({mean:.0f}). Possible disease or stress. '
                    f'Please investigate immediately.'
                ),
                related_production=today_record,
            )
            return {
                'detected': True,
                'drop_percent': round(drop_percent, 1),
                'average': round(mean),
                'today': today_total,
            }

    return {'detected': False}


def check_order_overcommitment():
    """
    Check if total pending orders exceed tomorrow's forecast.
    Create alert and notify admins if orders > forecasted production.
    """
    tomorrow = timezone.now().date() + timedelta(days=1)

    forecast = AIForecast.objects.filter(
        forecasted_date=tomorrow
    ).order_by('-created_at').first()
    if forecast:
        forecasted_eggs = forecast.forecasted_eggs
    else:
        prediction = predict_tomorrow_production()
        if not prediction:
            return None
        forecasted_eggs = prediction['predicted_eggs']

    orders = Order.objects.filter(
        delivery_date=tomorrow,
        status__in=['PENDING', 'APPROVED', 'IN_DELIVERY'],
    )
    total_orders = sum(
        o.quantity_eggs or (
            o.quantity * EGGS_PER_TRAY if o.is_tray else o.quantity
        )
        for o in orders
    )

    if total_orders > forecasted_eggs:
        overcommit = total_orders - forecasted_eggs
        existing = Alert.objects.filter(
            alert_type='OVERCOMMITMENT',
            created_at__date=timezone.localdate(),
        ).exists()

        if not existing:
            create_alert(
                alert_type='OVERCOMMITMENT',
                severity='WARNING',
                title='Order Overcommitment',
                message=(
                    f'Total orders for tomorrow ({total_orders}) exceed forecasted '
                    f'production ({forecasted_eggs}). You are short by {overcommit} eggs. '
                    f'Consider adjusting deliveries or increasing production.'
                ),
            )
            return {
                'detected': True,
                'total_orders': total_orders,
                'forecasted': forecasted_eggs,
                'shortage': overcommit,
            }

    return {'detected': False}


def generate_daily_forecast():
    """
    Generate and save tomorrow's forecast.
    """
    backfill_forecast_actuals()
    prediction = predict_tomorrow_production()
    if not prediction:
        return None

    latest = Production.objects.order_by('-date').first()
    if not latest:
        return None

    defaults = {
        'production': latest,
        'forecasted_eggs': prediction['predicted_eggs'],
        'confidence_score': prediction['confidence'],
        'model_used': prediction.get('model_used', 'Ensemble')[:100],
    }

    forecast = AIForecast.objects.filter(
        forecasted_date=prediction['date']
    ).order_by('-created_at').first()
    if forecast:
        for field, value in defaults.items():
            setattr(forecast, field, value)
        forecast.save()
        return forecast

    return AIForecast.objects.create(
        forecasted_date=prediction['date'],
        **defaults,
    )


def run_all_ai_tasks():
    """
    Run all AI tasks: forecast, anomaly detection, overcommitment check,
    low-stock check, and actual forecast backfill.
    """
    results = {}
    results['backfilled_forecasts'] = backfill_forecast_actuals()

    forecast = generate_daily_forecast()
    prediction = predict_tomorrow_production()
    results['forecast'] = {
        'date': str(forecast.forecasted_date) if forecast else None,
        'predicted_eggs': forecast.forecasted_eggs if forecast else None,
        'confidence': float(forecast.confidence_score) if forecast else None,
        'model_used': forecast.model_used if forecast else None,
        'backtest_mae': prediction.get('backtest_mae') if prediction else None,
        'backtest_mape': prediction.get('backtest_mape') if prediction else None,
        'training_days': prediction.get('training_days') if prediction else None,
    }

    results['anomaly'] = detect_anomaly()
    results['overcommitment'] = check_order_overcommitment()
    results['low_stock'] = check_low_stock()

    return results
