import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { auth, db } from '@/src/firebase/config';
import { collection, query, where, onSnapshot, limit } from 'firebase/firestore';

interface CrewChatButtonProps {
  className?: string;
  partnerId?: string;
}

export function CrewChatButton({ className, partnerId }: CrewChatButtonProps) {
  const navigate = useNavigate();
  const [hasUnreadOrSchedule, setHasUnreadOrSchedule] = useState(false);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    try {
      const q = query(
        collection(db, 'duoChats'),
        where('participants', 'array-contains', user.uid),
        limit(10)
      );

      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          let activeBadge = false;
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (
              data.activeSchedule &&
              data.activeSchedule.status === 'proposed' &&
              data.activeSchedule.proposedBy !== user.uid
            ) {
              activeBadge = true;
            } else if (data.lastSenderId && data.lastSenderId !== user.uid) {
              const lastSeenChat = localStorage.getItem(`rt_chat_seen_${docSnap.id}`);
              if (!lastSeenChat || Number(lastSeenChat) < (data.lastMessageTime || 0)) {
                activeBadge = true;
              }
            }
          });
          setHasUnreadOrSchedule(activeBadge);
        },
        () => {}
      );

      return () => unsubscribe();
    } catch {
      // Ignore
    }
  }, []);

  const handleClick = () => {
    if (partnerId) {
      navigate(`/chat?partnerId=${partnerId}`);
    } else {
      navigate('/chat');
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`relative w-9 h-9 rounded-lg bg-[#141414] border border-[#262626] hover:bg-[#1E1E1E] hover:border-[#3F3F46] active:scale-95 cursor-pointer flex items-center justify-center shrink-0 text-[#E4E4E7] hover:text-white transition-colors ${className || ''}`}
      title="Crew Chat & Schedule"
      aria-label="Open Crew Chat & Schedule"
    >
      <MessageSquare size={16} strokeWidth={1.65} />
      {hasUnreadOrSchedule && (
        <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white border border-[#0A0A0A]" />
        </span>
      )}
    </button>
  );
}
