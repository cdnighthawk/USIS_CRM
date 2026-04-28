import React, { useEffect } from 'react';

interface ToastProps {
  notifications: { type: string; message: string }[];
  onClear: () => void;
}

const Toast: React.FC<ToastProps> = ({ notifications, onClear }) => {
  useEffect(() => {
    if (notifications.length > 0) {
      const timer = setTimeout(() => {
        onClear();
      }, 6000);
      return () => clearTimeout(timer);
    }
  }, [notifications, onClear]);

  if (!notifications.length) return null;

  return (
    <div className="fixed top-6 right-6 z-[10000] flex flex-col gap-2">
      {notifications.map((notif, i) => (
        <div
          key={i}
          className={`px-6 py-4 rounded-2xl shadow-xl text-white flex items-center gap-3 max-w-xs ${
            notif.type === 'success' ? 'bg-green-600' : 'bg-blue-600'
          }`}
        >
          <span>{notif.message}</span>
        </div>
      ))}
    </div>
  );
};

export default Toast;
