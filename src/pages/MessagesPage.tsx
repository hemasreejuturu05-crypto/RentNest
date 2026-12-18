import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCheck, MessageSquare, Send } from 'lucide-react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage } from '../lib/api';
import type { ChatMessage, ConversationItem } from '../types/rentnest';

export function MessagesPage() {
  const { user, socket, isConnected, refreshUnreadCount } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(searchParams.get('conv'));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [error, setError] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get<{ conversations: ConversationItem[] }>('/conversations');
      setConversations(res.data.conversations);
      if (!activeId && res.data.conversations.length > 0) {
        const firstId = res.data.conversations[0].id;
        setActiveId(firstId);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load conversations.'));
    } finally {
      setLoadingList(false);
    }
  }, [activeId]);

  const loadMessages = useCallback(
    async (convId: string) => {
      setLoadingMsgs(true);
      try {
        const res = await api.get<{ messages: ChatMessage[] }>(`/conversations/${convId}/messages`);
        setMessages(res.data.messages);
        await api.post(`/conversations/${convId}/read`);
        refreshUnreadCount();
      } catch (err) {
        setError(extractErrorMessage(err, 'Failed to load messages.'));
      } finally {
        setLoadingMsgs(false);
      }
    },
    [refreshUnreadCount]
  );

  useEffect(() => {
    if (user && user.role !== 'admin') {
      loadConversations();
    }
  }, [user, loadConversations]);

  useEffect(() => {
    if (activeId) {
      setSearchParams({ conv: activeId }, { replace: true });
      loadMessages(activeId);
      if (socket) {
        socket.emit('conversation:join', activeId);
        socket.emit('messages:markRead', { conversationId: activeId });
      }
    }
  }, [activeId, socket, loadMessages, setSearchParams]);

  // Real-time Socket.IO event handlers
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: ChatMessage) => {
      if (msg.conversation_id === activeId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (msg.sender_id !== user?.id) {
          socket.emit('messages:markRead', { conversationId: activeId });
        }
      }
      loadConversations();
    };

    const handleTyping = (payload: {
      conversationId: string;
      userId: string;
      userName: string;
      isTyping: boolean;
    }) => {
      if (payload.conversationId === activeId && payload.userId !== user?.id) {
        setTypingUser(payload.isTyping ? payload.userName : null);
      }
    };

    const handleRead = (payload: { conversationId: string; readerId: string }) => {
      if (payload.conversationId === activeId && payload.readerId !== user?.id) {
        setMessages((prev) =>
          prev.map((m) => (m.sender_id === user?.id ? { ...m, is_read: 1 } : m))
        );
      }
    };

    const handleConvUpdate = () => {
      loadConversations();
    };

    socket.on('message:new', handleNewMessage);
    socket.on('typing:update', handleTyping);
    socket.on('messages:read', handleRead);
    socket.on('conversation:update', handleConvUpdate);

    return () => {
      socket.off('message:new', handleNewMessage);
      socket.off('typing:update', handleTyping);
      socket.off('messages:read', handleRead);
      socket.off('conversation:update', handleConvUpdate);
    };
  }, [socket, activeId, user?.id, loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typingUser]);

  if (!user) return <Navigate to="/auth?role=tenant" replace />;
  if (user.role === 'admin') return <Navigate to="/admin" replace />;

  const activeConv = conversations.find((c) => c.id === activeId) || null;

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!socket || !activeId) return;
    socket.emit('typing:start', { conversationId: activeId });
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      socket.emit('typing:stop', { conversationId: activeId });
    }, 1200);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeId || !socket) return;
    socket.emit('message:send', { conversationId: activeId, body: text });
    socket.emit('typing:stop', { conversationId: activeId });
    setDraft('');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">Messages</h1>
          <p className="mt-1 text-sm text-slate-600">
            Direct real-time messaging between tenants and property owners.
          </p>
        </div>
        <div className="text-xs font-medium text-slate-500">
          {isConnected ? 'Live Socket Connected' : 'Connecting...'}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid h-[640px] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-12">
        {/* Conversation List */}
        <aside className="overflow-y-auto border-b border-slate-200 lg:col-span-4 lg:border-b-0 lg:border-r">
          {loadingList ? (
            <div className="p-6 text-sm text-slate-500">Loading conversations...</div>
          ) : conversations.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="mb-3 h-8 w-8 text-slate-300" />
              <p className="text-sm font-medium text-slate-800">No conversations yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Open any property listing and click Message Owner to start chatting.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {conversations.map((conv) => {
                const counterpart =
                  user.role === 'tenant' ? conv.owner_name : conv.tenant_name;
                const isSelected = conv.id === activeId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setActiveId(conv.id)}
                    className={`flex w-full items-start gap-3 p-4 text-left transition-colors ${
                      isSelected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                      {conv.property_image && (
                        <img
                          src={conv.property_image}
                          alt={conv.property_title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-display text-sm font-semibold text-slate-950">
                          {counterpart}
                        </span>
                        {conv.unread_count > 0 && (
                          <span className="font-mono text-xs font-semibold text-[#0F2922] tabular-nums">
                            {conv.unread_count} new
                          </span>
                        )}
                      </div>
                      <div className="truncate text-xs text-slate-500">{conv.property_title}</div>
                      <div className="mt-1 truncate text-xs text-slate-600">
                        {conv.last_message || 'No messages yet'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Message Thread */}
        <section className="flex flex-col lg:col-span-8">
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
              Select a conversation to view messages.
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div>
                  <div className="font-display text-sm font-semibold text-slate-950">
                    {user.role === 'tenant' ? activeConv.owner_name : activeConv.tenant_name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {activeConv.property_title} · {activeConv.property_city}
                  </div>
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAF9F7] p-6">
                {loadingMsgs ? (
                  <div className="text-xs text-slate-500">Loading history...</div>
                ) : messages.length === 0 ? (
                  <div className="text-center text-xs text-slate-500">
                    Send the first message below.
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_id === user.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            isMine
                              ? 'bg-[#0F2922] text-white'
                              : 'border border-slate-200 bg-white text-slate-900'
                          }`}
                        >
                          {m.body}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                          <span>
                            {new Date(m.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isMine && (
                            <span className="inline-flex items-center gap-0.5 text-slate-500">
                              <CheckCheck className="h-3 w-3" />
                              {m.is_read ? 'Read' : 'Sent'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {typingUser && (
                  <div className="text-xs italic text-slate-500">{typingUser} is typing...</div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="flex items-center gap-3 border-t border-slate-200 bg-white px-4 py-3"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  placeholder="Write a message..."
                  className="h-11 flex-1 rounded-lg border border-slate-300 px-3.5 text-sm focus:border-[#0F2922] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#0F2922] px-5 text-sm font-medium text-white hover:bg-[#173d33] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
