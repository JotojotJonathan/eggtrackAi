import { useState } from 'react';
import API from '../api/api';
import Icon from './Icon';
import toast from 'react-hot-toast';

interface ExportButtonProps {
  url: string;
  filename: string;
  label?: string;
}

const ExportButton = ({ url, filename, label = 'Export CSV' }: ExportButtonProps) => {
  const [loading, setLoading] = useState(false);

  const handleExport = async () => {
    setLoading(true);
    try {
      const response = await API.get(url, { responseType: 'blob' });
      const blob = response.data;
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      toast.success('Download started');
    } catch {
      toast.error('Failed to export');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <Icon name="download" className="h-4 w-4" />
      {loading ? 'Downloading...' : label}
    </button>
  );
};

export default ExportButton;
