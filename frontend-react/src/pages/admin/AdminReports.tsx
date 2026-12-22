import { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import { downloadBackup, getReports } from '../../api/api';
import type { ReportData } from '../../api/api';
import { useAdminAppearance } from '../../context/AdminAppearanceContext';
import { Button, Card, PageHeader, Spinner, StatCard } from '../../components/ui';

const EMPTY_REPORT: ReportData = {
  production: [],
  sales: [],
  totals: { total_eggs: 0, total_orders: 0, total_revenue: 0 },
};

const AdminReports = () => {
  const [data, setData] = useState<ReportData>(EMPTY_REPORT);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);
  const { appearance } = useAdminAppearance();
  const dark = appearance.theme_mode === 'dark';

  useEffect(() => {
    loadReports();
  }, []);

  const loadReports = async () => {
    try {
      const res = await getReports();
      setData(res.data);
    } catch {
      toast.error('Failed to load reports');
    } finally {
      setLoading(false);
    }
  };

  const exportBackup = async () => {
    setBackingUp(true);
    try {
      await downloadBackup();
      toast.success('Backup downloaded');
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to download backup');
    } finally {
      setBackingUp(false);
    }
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(20);
    doc.text('EggTrack AI Report', 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 105, 28, { align: 'center' });

    doc.setFontSize(14);
    doc.text('Summary', 20, 45);
    doc.setFontSize(11);
    doc.text(`Total Eggs Produced: ${data.totals.total_eggs}`, 20, 55);
    doc.text(`Total Orders: ${data.totals.total_orders}`, 20, 62);
    doc.text(`Total Revenue: PHP ${Number(data.totals.total_revenue || 0).toFixed(2)}`, 20, 69);

    autoTable(doc, {
      startY: 80,
      head: [['Date', 'Eggs', 'Good']],
      body: data.production.map((p) => [p.date, p.eggs, p.good]),
      theme: 'grid',
      headStyles: { fillColor: [5, 150, 105] },
    });

    doc.save('eggtrack-report.pdf');
    toast.success('Report downloaded');
  };

  if (loading) return <Spinner label="Loading reports..." />;

  const gridColor = dark ? '#1e293b' : '#e2e8f0';
  const axisColor = dark ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: dark ? '#0f172a' : '#ffffff',
    borderColor: dark ? '#334155' : '#e2e8f0',
    color: dark ? '#f8fafc' : '#0f172a',
    borderRadius: '12px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Production and sales performance over the last 30 days."
        icon="reports"
        actions={
          <>
            <Button variant="outline" icon="download" onClick={exportBackup} disabled={backingUp}>
              {backingUp ? 'Preparing backup...' : 'Download backup'}
            </Button>
            <Button variant="outline" icon="download" onClick={exportPDF}>Export PDF</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Total Eggs (30 days)" value={data.totals.total_eggs} icon="egg" tone="emerald" />
        <StatCard label="Total Orders" value={data.totals.total_orders} icon="orders" tone="blue" />
        <StatCard
          label="Total Revenue"
          value={`₱${Number(data.totals.total_revenue || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          icon="wallet"
          tone="amber"
        />
      </div>

      <Card className="p-5 lg:p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">Production trend</h2>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={data.production}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis dataKey="date" stroke={axisColor} fontSize={12} />
            <YAxis stroke={axisColor} fontSize={12} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend />
            <Line type="monotone" dataKey="eggs" stroke="#10b981" strokeWidth={2} name="Total eggs" dot={false} />
            <Line type="monotone" dataKey="good" stroke="#3b82f6" strokeWidth={2} name="Good eggs" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <Card className="p-5 lg:p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">Sales trend</h2>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data.sales}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
            <XAxis dataKey="date" stroke={axisColor} fontSize={12} />
            <YAxis stroke={axisColor} fontSize={12} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend />
            <Bar dataKey="revenue" fill="#f59e0b" name="Revenue (PHP)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
};

export default AdminReports;
