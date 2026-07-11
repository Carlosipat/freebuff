import { useApp } from '@/context/AppContext';

export function ToastContainer() {
  const { state, dispatch } = useApp();

  if (state.toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[3000] flex flex-col gap-2 pointer-events-none">
      {state.toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.type}`}>
          <svg className="toast-icon" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            {toast.type === 'success' ? (
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            ) : toast.type === 'error' ? (
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
            )}
          </svg>
          <span className="flex-1 min-w-0">{toast.message}</span>
          {toast.action && (
            <button
              className="flex-shrink-0 px-2.5 py-1 rounded-[6px] text-[12px] font-semibold bg-white/15 hover:bg-white/25 text-white transition-colors"
              onClick={() => {
                toast.action?.onClick();
                dispatch({ type: 'REMOVE_TOAST', id: toast.id });
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
