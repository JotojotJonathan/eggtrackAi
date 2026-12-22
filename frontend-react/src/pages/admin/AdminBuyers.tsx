import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createBuyer,
  deleteBuyer,
  EXPORT_URLS,
  getBuyers,
  updateBuyer,
} from '../../api/api';
import type { Buyer } from '../../api/api';
import { provinces, barangays, provincesList } from '../../data/philippines';
import SearchBar from '../../components/SearchBar';
import Pagination from '../../components/Pagination';
import ExportButton from '../../components/ExportButton';
import Icon from '../../components/Icon';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
} from '../../components/ui';
import toast from 'react-hot-toast';
import {
  PHONE_NUMBER_ERROR,
  isValidPhoneNumber,
  sanitizePhoneNumberInput,
} from '../../utils/phone';

const AdminBuyers = () => {
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Buyer | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    province: '',
    municipality: '',
    barangay: '',
    purok: '',
    landmark: '',
    is_active: true,
  });

  const itemsPerPage = 10;

  useEffect(() => {
    loadBuyers();
  }, []);

  const filtered = useMemo(() => {
    let result = [...buyers];
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(
        (b) =>
          b.name.toLowerCase().includes(s) ||
          b.email.toLowerCase().includes(s) ||
          b.phone?.includes(s)
      );
    }
    return result;
  }, [search, buyers]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const loadBuyers = async () => {
    try {
      const res = await getBuyers();
      setBuyers(res.data);
    } catch {
      toast.error('Failed to load buyers');
    } finally {
      setLoading(false);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setFormData({
      name: '',
      email: '',
      phone: '',
      province: 'Bohol',
      municipality: '',
      barangay: '',
      purok: '',
      landmark: '',
      is_active: true,
    });
    setShowModal(true);
  };

  const openEdit = (b: Buyer) => {
    setEditing(b);
    setFormData({
      name: b.name,
      email: b.email,
      phone: b.phone,
      province: b.province || 'Bohol',
      municipality: b.municipality || '',
      barangay: b.barangay || '',
      purok: b.purok || '',
      landmark: b.landmark || '',
      is_active: b.is_active,
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!formData.name || !formData.email || !formData.phone) {
      toast.error('Name, email, and phone are required');
      return;
    }
    if (!isValidPhoneNumber(formData.phone)) {
      toast.error(PHONE_NUMBER_ERROR);
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateBuyer(editing.id, formData);
        toast.success('Buyer updated');
      } else {
        await createBuyer(formData);
        toast.success('Buyer added');
      }
      setShowModal(false);
      await loadBuyers();
    } catch (error: any) {
      const data = error?.response?.data;
      const message =
        data && typeof data === 'object' ? Object.values(data).flat().join(', ') : 'Failed to save buyer';
      toast.error(message || 'Failed to save buyer');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this buyer?')) return;
    try {
      await deleteBuyer(id);
      toast.success('Buyer deleted');
      await loadBuyers();
    } catch (error: any) {
      toast.error(error.response?.data?.detail || error.response?.data?.error || 'Failed to delete buyer');
    }
  };

  const toggleActive = async (b: Buyer) => {
    try {
      await updateBuyer(b.id, { is_active: !b.is_active });
      await loadBuyers();
    } catch {
      toast.error('Failed to update buyer');
    }
  };

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  const municipalities = formData.province ? provinces[formData.province] || [] : [];
  const barangayList = formData.municipality ? barangays[formData.municipality] || [] : [];

  return (
    <div>
      <PageHeader
        title="Buyers"
        description="Manage buyer accounts and delivery addresses."
        icon="buyers"
        actions={
          <>
            <ExportButton url={EXPORT_URLS.buyers} filename="buyers.csv" />
            <Button icon="plus" onClick={openAdd}>
              Add buyer
            </Button>
          </>
        }
      />

      <Card className="mb-5 p-4">
        <SearchBar value={search} onChange={setSearch} placeholder="Search buyers by name, email, or phone..." />
      </Card>

      {loading ? (
        <Spinner label="Loading buyers..." />
      ) : paginated.length === 0 ? (
        <Card>
          <EmptyState icon="buyers" title="No buyers found" description="Add a buyer or adjust your search." />
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="hidden px-4 py-3 lg:table-cell">Address</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginated.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{b.name}</td>
                      <td className="px-4 py-3">
                        <p className="text-slate-700 dark:text-slate-300">{b.email}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{b.phone}</p>
                      </td>
                      <td className="hidden px-4 py-3 text-xs text-slate-500 dark:text-slate-400 lg:table-cell">
                        {b.barangay && b.municipality ? `${b.barangay}, ${b.municipality}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => toggleActive(b)}
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset transition ${
                            b.is_active
                              ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-400/20'
                              : 'bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-400/20'
                          }`}
                        >
                          {b.is_active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Link
                            to={`/admin/map?buyer=${b.id}`}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                            title="View on map"
                          >
                            <Icon name="map" className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEdit(b)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                            title="Edit buyer"
                          >
                            <Icon name="edit" className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(b.id)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-900 dark:hover:bg-red-950 dark:hover:text-red-300"
                            title="Delete buyer"
                          >
                            <Icon name="trash" className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      )}

      {showModal && (
        <Modal
          title={editing ? 'Edit buyer' : 'Add buyer'}
          description="Buyer details are used for delivery and geocoding."
          onClose={() => setShowModal(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setShowModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving} icon="check">
                {saving ? 'Saving...' : 'Save buyer'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full name" required>
                <Input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Juan Dela Cruz"
                />
              </Field>
              <Field label="Phone" hint="11 digits, starting with 09" required>
                <Input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: sanitizePhoneNumberInput(e.target.value) })
                  }
                  placeholder="09171234567"
                  inputMode="numeric"
                  maxLength={11}
                  pattern="09[0-9]{9}"
                  title={PHONE_NUMBER_ERROR}
                />
              </Field>
            </div>
            <Field label="Email" required>
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="buyer@example.com"
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Province">
                <Select
                  value={formData.province}
                  onChange={(e) =>
                    setFormData({ ...formData, province: e.target.value, municipality: '', barangay: '' })
                  }
                >
                  <option value="">Select province</option>
                  {provincesList.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Municipality / City">
                <Select
                  value={formData.municipality}
                  onChange={(e) =>
                    setFormData({ ...formData, municipality: e.target.value, barangay: '' })
                  }
                  disabled={!formData.province}
                >
                  <option value="">Select municipality</option>
                  {municipalities.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Barangay">
                <Select
                  value={formData.barangay}
                  onChange={(e) => setFormData({ ...formData, barangay: e.target.value })}
                  disabled={!formData.municipality}
                >
                  <option value="">Select barangay</option>
                  {barangayList.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Purok / Street">
                <Input
                  type="text"
                  value={formData.purok}
                  onChange={(e) => setFormData({ ...formData, purok: e.target.value })}
                  placeholder="e.g. Purok 3"
                />
              </Field>
            </div>
            <Field label="Landmark" hint="Optional">
              <Input
                type="text"
                value={formData.landmark}
                onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                placeholder="Near barangay hall"
              />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AdminBuyers;
