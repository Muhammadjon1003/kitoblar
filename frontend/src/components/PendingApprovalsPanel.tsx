import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { API } from '../context/contextHelpers';

export default function PendingApprovalsPanel() {
  const { orders, currentUser, refreshOrders, fireToast } = useApp();
  const [busyAction, setBusyAction] = useState<{ id: string; action: 'approve' | 'reject' } | null>(null);

  const pendingOrders = orders.filter(o => o.status === 'PENDING_APPROVAL');
  const userRole = currentUser?.role || '';
  const canApprove = userRole === 'SUPER_ADMIN' || userRole === 'MANAGER';

  if (!canApprove) return null;

  const handleAction = async (orderId: string, action: 'approve' | 'reject') => {
    setBusyAction({ id: orderId, action });
    try {
      const res = await fetch(`${API}/backend/orders/${orderId}/${action}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-role': userRole,
        },
        body: JSON.stringify({ userRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      await refreshOrders();
      fireToast(
        action === 'approve'
          ? 'Buyurtma so\'rovi tasdiqlandi (CREATED).'
          : 'Buyurtma so\'rovi rad etildi (CANCELLED).'
      );
    } catch (err: any) {
      fireToast(`Xatolik: ${err.message}`, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-900">
          ⏳ Tasdiqlash kutilayotgan buyurtmalar (90-kun qoidasi): {pendingOrders.length} ta
        </h2>
      </div>

      {pendingOrders.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
          Hozircha tasdiqlash kutilayotgan buyurtmalar yo'q.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {pendingOrders.map((order: any) => (
            <div
              key={order.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="space-y-1.5 text-sm text-gray-800">
                <div className="font-semibold text-gray-900">
                  {order.studentName || 'Talaba'}
                </div>
                <div className="text-xs text-gray-500">
                  {order.groupName || 'Guruh'}
                </div>
                <div className="text-xs text-gray-500">
                  O'qituvchi: {order.teacherName || '—'}
                </div>
                {order.comment && (() => {
                  const cleanComment = order.comment
                    .replace(/\[90-kun ruxsat so'rovi\]\s*/g, '')
                    .replace(/\[Menejer uchun:\s*([^\]]*)\]/g, '$1')
                    .trim();
                  return cleanComment ? (
                    <div className="mt-2 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-800">
                      Izoh: {cleanComment}
                    </div>
                  ) : null;
                })()}
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyAction?.id === order.id}
                  onClick={() => handleAction(order.id, 'approve')}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busyAction?.id === order.id && busyAction.action === 'approve' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Tasdiqlanmoqda...
                    </>
                  ) : (
                    'Tasdiqlash'
                  )}
                </button>
                <button
                  type="button"
                  disabled={busyAction?.id === order.id}
                  onClick={() => handleAction(order.id, 'reject')}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {busyAction?.id === order.id && busyAction.action === 'reject' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Rad etilmoqda...
                    </>
                  ) : (
                    'Rad etish'
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
