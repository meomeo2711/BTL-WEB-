import { useState, useEffect } from 'react';
import {
  Search, Plus, Pencil, Trash2, Users, Coffee,
  LogOut, Sparkles, CreditCard, Banknote, QrCode, Clock,
} from 'lucide-react';
import { tableApi, orderApi, settingsApi } from '../api';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, searchList } from '../utils/text';
import Modal from '../components/Modal';
import PrintBill from '../components/PrintBill';

const STATUS = {
  available: { label: 'Trống', className: 'badge-mint' },
  occupied: { label: 'Có khách', className: 'badge-sky' },
  cleaning: { label: 'Cần dọn', className: 'badge-warning' },
};

const PAYMENT_METHODS = [
  { key: 'cash', label: 'Tiền mặt', icon: Banknote },
  { key: 'transfer', label: 'Chuyển khoản', icon: CreditCard },
  { key: 'vietqr', label: 'VietQR', icon: QrCode },
];

const EMPTY = { name: '', area: 'Khu vực chính', capacity: 2, x: 0, y: 0, shape: 'square' };

export default function TablesPage() {
  const toast = useToast();
  const { isAdmin } = useAuth();

  const [tables, setTables] = useState([]);
  const [shop, setShop] = useState(null);
  const [keyword, setKeyword] = useState('');
  const [area, setArea] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);

  // State thanh toán cho đơn tạo tại bàn (Thanh toán sau)
  const [payTable, setPayTable] = useState(null);
  const [payMethod, setPayMethod] = useState('cash');
  const [amountPaid, setAmountPaid] = useState('');
  const [qrData, setQrData] = useState('');
  const [qrError, setQrError] = useState('');
  const [paidBill, setPaidBill] = useState(null);

  const load = async () => {
    try {
      const res = await tableApi.list({});
      setTables(res.data || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    settingsApi
      .get()
      .then((res) => setShop(res.data))
      .catch(() => {});
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const areas = [...new Set(tables.map((t) => t.area))];
  const filtered = searchList(
    tables.filter(
      (t) =>
        (area === 'all' || t.area === area) &&
        (statusFilter === 'all' || t.status === statusFilter)
    ),
    keyword,
    ['area']
  );

  const handleSave = async () => {
    if (!form.name.trim()) return toast.error('Vui lòng nhập tên bàn');
    try {
      const payload = { ...form, capacity: Number(form.capacity || 2) };
      if (editingId) {
        await tableApi.update(editingId, payload);
        toast.success('Đã cập nhật bàn');
      } else {
        await tableApi.create(payload);
        toast.success('Đã thêm bàn');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (t) => {
    if (!window.confirm(`Xoá bàn "${t.name}"?`)) return;
    try {
      await tableApi.remove(t._id);
      toast.success('Đã xoá bàn');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Khách rời bàn -> chuyển sang Cần dọn (cleaning)
  const handleLeaveTable = async (t) => {
    if (t.hasUnpaidOrder || t.activeOrder?.status === 'pending') {
      toast.error(`Bàn ${t.name} chưa thanh toán! Vui lòng thanh toán trước khi xác nhận khách rời bàn.`);
      openPayModal(t);
      return;
    }
    try {
      const res = await tableApi.leave(t._id);
      toast.success(res.message || `Bàn ${t.name} đã chuyển sang Cần dọn`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Đã dọn xong -> reset dữ liệu và đưa về Trống (available)
  const handleCleanTable = async (t) => {
    try {
      const res = await tableApi.clean(t._id);
      toast.success(res.message || `Bàn ${t.name} đã dọn xong và sẵn sàng đón khách`);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Mở modal thanh toán đơn đang chờ của bàn
  const openPayModal = (t) => {
    const ord = t.activeOrder;
    if (!ord) return;
    setPayTable(t);
    setPayMethod('cash');
    setAmountPaid(String(ord.total || 0));
    setQrData('');
    setQrError('');
  };

  const fetchQR = async (order) => {
    setQrError('');
    setQrData('');
    try {
      const res = await settingsApi.generateQR({
        amount: order.total,
        addInfo: `QUADRA ${order.tableName || order.orderNo}`.trim(),
      });
      setQrData(res.data?.qrDataUrl || '');
    } catch (err) {
      setQrError(err.message);
    }
  };

  const handleConfirmPay = async () => {
    const ord = payTable?.activeOrder;
    if (!ord) return;
    try {
      const res = await orderApi.pay(ord._id, {
        paymentMethod: payMethod,
        amountPaid: Number(amountPaid) || ord.total,
      });
      toast.success(`Thanh toán bàn ${payTable.name} thành công!`);
      setPaidBill(res.data);
      setPayTable(null);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) {
    return (
      <div className="loading-center">
        <div className="spinner" />
      </div>
    );
  }

  const activePayOrder = payTable?.activeOrder;
  const paidNum = Number(amountPaid) || 0;
  const changeNum = activePayOrder ? Math.max(0, paidNum - activePayOrder.total) : 0;

  return (
    <div>
      <div className="toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            className="input"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm tên bàn hoặc khu vực..."
          />
        </div>

        <div className="chip-row">
          {[
            { k: 'all', label: `Tất cả (${tables.length})` },
            { k: 'available', label: `Trống (${tables.filter((x) => x.status === 'available').length})` },
            { k: 'occupied', label: `Có khách (${tables.filter((x) => x.status === 'occupied').length})` },
            { k: 'cleaning', label: `Cần dọn (${tables.filter((x) => x.status === 'cleaning').length})` },
          ].map((s) => (
            <button
              key={s.k}
              className={`chip ${statusFilter === s.k ? 'active' : ''}`}
              onClick={() => setStatusFilter(s.k)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <button className={`chip ${area === 'all' ? 'active' : ''}`} onClick={() => setArea('all')}>
            Mọi khu vực
          </button>
          {areas.map((a) => (
            <button key={a} className={`chip ${area === a ? 'active' : ''}`} onClick={() => setArea(a)}>
              {a}
            </button>
          ))}
        </div>

        <div style={{ flex: 1 }} />
        {isAdmin && (
          <button
            className="btn"
            onClick={() => {
              setForm(EMPTY);
              setEditingId(null);
              setModalOpen(true);
            }}
          >
            <Plus size={16} /> Thêm bàn
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty">
          <div className="ico"><Coffee size={26} /></div>
          <b>Không tìm thấy bàn</b>
        </div>
      ) : (
        <div className="floor-plan">
          {filtered.map((t) => {
            const st = STATUS[t.status] || STATUS.available;
            const isCleaning = t.status === 'cleaning';
            const isOccupied = t.status === 'occupied';
            const isUnpaid = t.hasUnpaidOrder || t.activeOrder?.status === 'pending';

            return (
              <div
                key={t._id}
                className={`floor-table table-${t.status}`}
                style={{
                  borderColor: isCleaning ? '#f59e0b' : isOccupied ? '#3b82f6' : undefined,
                  backgroundColor: isCleaning ? '#fffbeb' : isOccupied ? '#f8fbff' : undefined,
                }}
              >
                <div className="ft-head">
                  <b>{t.name}</b>
                  <span className={`badge ${st.className}`}>{st.label}</span>
                </div>

                <div className="ft-meta">
                  <span>
                    <Users size={12} /> {t.capacity} chỗ
                  </span>
                  <span>{t.area}</span>
                </div>

                {isOccupied && t.occupiedAt && (
                  <div style={{ fontSize: 11.5, color: 'var(--ink-500)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={12} /> Vào bàn lúc {new Date(t.occupiedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                )}

                {isOccupied && t.activeOrder && (
                  <div className="ft-order" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>
                        {t.activeOrder.items?.reduce((s, it) => s + (it.quantity || 1), 0) || 0} món
                      </span>
                      <b>{formatCurrency(t.activeOrder.total)}</b>
                    </div>
                    <div>
                      {isUnpaid ? (
                        <span className="badge badge-danger" style={{ fontSize: 11 }}>
                          Chưa thanh toán
                        </span>
                      ) : (
                        <span className="badge badge-mint" style={{ fontSize: 11 }}>
                          Đã thanh toán
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Các nút thao tác vòng đời bàn cho nhân viên & quản lý */}
                <div className="ft-actions" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {isOccupied && isUnpaid && (
                    <button
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => openPayModal(t)}
                    >
                      <CreditCard size={13} /> Thanh toán
                    </button>
                  )}

                  {isOccupied && (
                    <button
                      className="btn btn-sky btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => handleLeaveTable(t)}
                    >
                      <LogOut size={13} /> Khách rời bàn
                    </button>
                  )}

                  {isCleaning && (
                    <button
                      className="btn btn-sm"
                      style={{
                        flex: 1,
                        backgroundColor: '#f59e0b',
                        borderColor: '#f59e0b',
                        color: '#fff',
                      }}
                      onClick={() => handleCleanTable(t)}
                    >
                      <Sparkles size={13} /> Đã dọn xong
                    </button>
                  )}

                  {isAdmin && (
                    <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
                      <button
                        className="btn btn-ghost btn-sm btn-icon"
                        title="Sửa bàn"
                        onClick={() => {
                          setForm({
                            name: t.name,
                            area: t.area,
                            capacity: t.capacity,
                            x: t.x,
                            y: t.y,
                            shape: t.shape,
                          });
                          setEditingId(t._id);
                          setModalOpen(true);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        className="btn btn-danger btn-sm btn-icon"
                        title="Xoá bàn"
                        onClick={() => handleDelete(t)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal thêm / sửa bàn */}
      <Modal
        open={modalOpen}
        title={editingId ? 'Cập nhật bàn' : 'Thêm bàn'}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>
              Huỷ
            </button>
            <button className="btn" onClick={handleSave}>
              💾 Lưu
            </button>
          </>
        }
      >
        <div className="form-grid">
          <div className="field">
            <label>Tên bàn *</label>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ví dụ: A1"
            />
          </div>
          <div className="field">
            <label>Khu vực</label>
            <input
              className="input"
              value={form.area}
              onChange={(e) => setForm({ ...form, area: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Sức chứa</label>
            <input
              className="input"
              type="number"
              value={form.capacity}
              onChange={(e) => setForm({ ...form, capacity: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Hình dạng</label>
            <select
              className="select"
              value={form.shape}
              onChange={(e) => setForm({ ...form, shape: e.target.value })}
            >
              <option value="square">Vuông</option>
              <option value="round">Tròn</option>
            </select>
          </div>
        </div>
      </Modal>

      {/* Modal thanh toán đơn tại bàn */}
      <Modal
        open={Boolean(payTable && activePayOrder)}
        title={`Thanh toán bàn ${payTable?.name || ''} • ${activePayOrder?.orderNo || ''}`}
        onClose={() => setPayTable(null)}
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setPayTable(null)}>
              Huỷ
            </button>
            <button className="btn" onClick={handleConfirmPay}>
              Xác nhận thanh toán
            </button>
          </>
        }
      >
        {activePayOrder && (
          <>
            <div className="bill-items" style={{ marginBottom: 14 }}>
              {activePayOrder.items?.map((it, idx) => (
                <div key={idx} className="bill-row">
                  <span>
                    {it.quantity}× {it.name}
                    {it.size ? ` (${it.size})` : ''}
                  </span>
                  <b>{formatCurrency(it.total)}</b>
                </div>
              ))}
            </div>

            <div className="pay-summary">
              <div className="pay-total">
                <span>CẦN THU</span>
                <span>{formatCurrency(activePayOrder.total)}</span>
              </div>
            </div>

            <div className="field" style={{ marginTop: 14 }}>
              <label>Phương thức thanh toán</label>
              <div className="chip-row">
                {PAYMENT_METHODS.map((pm) => {
                  const Icon = pm.icon;
                  return (
                    <button
                      key={pm.key}
                      className={`chip ${payMethod === pm.key ? 'active' : ''}`}
                      onClick={() => {
                        setPayMethod(pm.key);
                        if (pm.key === 'vietqr') fetchQR(activePayOrder);
                      }}
                    >
                      <Icon size={14} /> {pm.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {payMethod === 'vietqr' && (
              <div className="vietqr-box" style={{ marginTop: 12 }}>
                {qrData ? (
                  <>
                    <div className="vietqr-img">
                      <img src={qrData} alt="QR VietQR" />
                    </div>
                    <div className="vietqr-name">{shop?.shopName || 'QUADRA Coffee'}</div>
                    <div>Số tài khoản: <b>{shop?.vietqr?.accountNumber}</b></div>
                    <div>Chủ tài khoản: <b>{shop?.vietqr?.accountName}</b></div>
                  </>
                ) : (
                  <>
                    <div className="vietqr-name">{shop?.shopName || 'QUADRA Coffee'}</div>
                    <div>Số tài khoản: <b>{shop?.vietqr?.accountNumber || 'Chưa cấu hình'}</b></div>
                    {qrError && <div style={{ color: 'var(--danger)', fontSize: 12 }}>{qrError}</div>}
                  </>
                )}
              </div>
            )}

            {payMethod === 'cash' && (
              <div className="field" style={{ marginTop: 14 }}>
                <label>Tiền khách trả</label>
                <input
                  className="input"
                  type="number"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(String(e.target.value).replace(/[^0-9]/g, ''))}
                />
                {changeNum > 0 && (
                  <div className="pay-change">
                    Tiền thừa: <b>{formatCurrency(changeNum)}</b>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </Modal>

      {/* Modal in hóa đơn sau khi thu tiền thành công */}
      <Modal
        open={Boolean(paidBill)}
        title={`Đã thanh toán • Hoá đơn ${paidBill?.orderNo || ''}`}
        onClose={() => setPaidBill(null)}
        footer={
          <>
            <PrintBill order={paidBill} shop={shop} />
            <button className="btn" onClick={() => setPaidBill(null)}>
              Đóng
            </button>
          </>
        }
      >
        {paidBill && (
          <div className="pay-summary">
            <div><span>Bàn</span><span>{paidBill.tableName || '—'}</span></div>
            <div className="pay-total"><span>ĐÃ THANH TOÁN</span><span>{formatCurrency(paidBill.total)}</span></div>
          </div>
        )}
      </Modal>
    </div>
  );
}