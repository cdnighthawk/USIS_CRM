import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  Box,
  CircularProgress,
  Chip,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
  Tooltip,
  Button,
  ToggleButton,
  ToggleButtonGroup,
  Alert,
  useTheme,
} from '@mui/material';
import {
  Chat as ChatIcon,
  Close as CloseIcon,
  AttachFile as AttachFileIcon,
  Image as ImageIcon,
  DeleteOutline as DeleteOutlineIcon,
  Save as SaveReviewIcon,
  Code as CodeIcon,
} from '@mui/icons-material';
import { aiApi } from '../services/api';
import { aiReviewBus } from '../events/aiReviewBus';
import OfflineStatusIndicator from './OfflineStatusIndicator';

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
};

type AIProvider = 'xai' | 'local';

type UploadedImage = {
  name: string;
  mime_type: string;
  data_url: string;
};

type SavedChatSession = {
  id: string;
  title: string;
  projectId: number | null;
  provider: AIProvider;
  chatMode: 'general' | 'construction_review' | 'code_assistant';
  activeDrawingId: number | null;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
};

type AttachedDoc = {
  name: string;
  size: number;
  file: File;
};

interface ChatBotProps {
  projectId?: number;
}

const CHAT_STORAGE_PREFIX = 'usis-crm.ai-chat.sessions.v1';
const MAX_SAVED_SESSIONS = 12;

const getChatStorageKey = (projectId?: number) => `${CHAT_STORAGE_PREFIX}:${projectId ?? 'global'}`;

const createChatSessionId = () => `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const buildChatTitle = (messages: ChatMessage[]) => {
  const firstUserMessage = messages.find((msg) => msg.role === 'user' && msg.content.trim());
  const rawTitle = firstUserMessage?.content.trim().replace(/\s+/g, ' ') || 'AI Conversation';
  return rawTitle.length > 48 ? `${rawTitle.slice(0, 45)}…` : rawTitle;
};

const readSavedChatSessions = (projectId?: number): SavedChatSession[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getChatStorageKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
};

const writeSavedChatSessions = (projectId: number | undefined, sessions: SavedChatSession[]) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getChatStorageKey(projectId), JSON.stringify(sessions.slice(0, MAX_SAVED_SESSIONS)));
  } catch {
    // Ignore storage failures; chat should still work normally.
  }
};

const extractSuggestedDrawingTitle = (messages: ChatMessage[]) => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role !== 'assistant' || !msg.content) continue;
    const match = msg.content.match(/Suggested drawing title:\s*(.+)/i);
    if (match?.[1]) {
      return match[1].trim().replace(/^[-:•\s]+/, '').replace(/["'`]+$/g, '').trim();
    }
  }
  return '';
};

const renderSimpleMarkdown = (value: string): string => {
  const escaped = (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const lines = escaped.split('\n');
  const htmlLines: string[] = [];
  let inList = false;
  let inCodeBlock = false;

  const applyInline = (text: string) =>
    text
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();

    if (line.startsWith('```')) {
      if (!inCodeBlock) {
        if (inList) {
          htmlLines.push('</ul>');
          inList = false;
        }
        htmlLines.push('<pre><code>');
        inCodeBlock = true;
      } else {
        htmlLines.push('</code></pre>');
        inCodeBlock = false;
      }
      continue;
    }

    if (inCodeBlock) {
      htmlLines.push(line);
      continue;
    }

    const listMatch = line.match(/^[-*]\s+(.+)$/);
    if (listMatch) {
      if (!inList) {
        htmlLines.push('<ul>');
        inList = true;
      }
      htmlLines.push(`<li>${applyInline(listMatch[1])}</li>`);
      continue;
    }

    if (inList) {
      htmlLines.push('</ul>');
      inList = false;
    }

    if (!line.trim()) {
      htmlLines.push('<br/>');
      continue;
    }

    const h3 = line.match(/^###\s+(.+)$/);
    const h2 = line.match(/^##\s+(.+)$/);
    const h1 = line.match(/^#\s+(.+)$/);
    if (h3) {
      htmlLines.push(`<h3>${applyInline(h3[1])}</h3>`);
    } else if (h2) {
      htmlLines.push(`<h2>${applyInline(h2[1])}</h2>`);
    } else if (h1) {
      htmlLines.push(`<h1>${applyInline(h1[1])}</h1>`);
    } else {
      htmlLines.push(`<p>${applyInline(line)}</p>`);
    }
  }

  if (inList) {
    htmlLines.push('</ul>');
  }
  if (inCodeBlock) {
    htmlLines.push('</code></pre>');
  }

  return htmlLines.join('');
};

const ChatBot: React.FC<ChatBotProps> = ({ projectId }) => {
  const theme = useTheme();
  const extractPayload = (response: any) => (response && typeof response === 'object' && 'data' in response ? response.data : response);

  const extractEventStreamReply = (raw: string): string => {
    const text = String(raw || '');
    if (!text.includes('data:')) return text.trim();

    let fullReply = '';
    const blocks = text.split(/\r?\n\r?\n/);
    for (const block of blocks) {
      const dataLines = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.replace(/^data:\s?/, ''));
      if (!dataLines.length) continue;
      const payloadText = dataLines.join('');
      try {
        const payload = JSON.parse(payloadText);
        if (payload?.type === 'chunk' && payload?.delta) {
          fullReply += String(payload.delta);
        } else if (payload?.type === 'done') {
          return String(payload.reply || fullReply || '').trim();
        }
      } catch {
        // Ignore malformed stream event fragments.
      }
    }
    return fullReply.trim();
  };

  const extractReplyText = (value: any): string => {
    if (value == null) return '';
    if (typeof value === 'string') return extractEventStreamReply(value);
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);

    if (Array.isArray(value)) {
      for (const item of value) {
        const nested = extractReplyText(item);
        if (nested) return nested;
      }
      return '';
    }

    if (typeof value === 'object') {
      const directKeys = ['reply', 'message', 'error', 'content', 'output_text', 'text'];
      for (const key of directKeys) {
        if (key in value) {
          const nested = extractReplyText((value as any)[key]);
          if (nested) return nested;
        }
      }

      const openAiLike = (value as any)?.choices?.[0]?.message?.content;
      const openAiReply = extractReplyText(openAiLike);
      if (openAiReply) return openAiReply;

      const outputReply = extractReplyText((value as any)?.output);
      if (outputReply) return outputReply;
    }

    return '';
  };

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [provider, setProvider] = useState<AIProvider>('xai');
  const [chatMode, setChatMode] = useState<'general' | 'construction_review' | 'code_assistant'>('general');
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<AttachedDoc[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [localAiStatus, setLocalAiStatus] = useState<'unknown' | 'running' | 'unreachable'>('unknown');
  const [activeDrawingId, setActiveDrawingId] = useState<number | null>(null);
  const [reviewSaved, setReviewSaved] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [renamingDrawing, setRenamingDrawing] = useState(false);
  const [chatSessionId, setChatSessionId] = useState(() => createChatSessionId());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileAttachInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  // pendingReview holds a review request received from DrawingViewer via the bus.
  // A separate effect below detects it and auto-sends once the component is ready.
  const pendingReviewRef = useRef<{
    message: string;
    provider: AIProvider;
    mode: 'general' | 'construction_review' | 'code_assistant';
    images: UploadedImage[];
    drawingId?: number | null;
    onSave?: (reviewResult: any) => void | Promise<void>;
  } | null>(null);
  const autoSendFiredRef = useRef(false);
  const hasLoadedSavedSessionRef = useRef(false);

  const persistCurrentSession = React.useCallback((nextMessages = messages) => {
    const trimmedMessages = nextMessages.filter((msg) => msg.content && msg.content.trim());
    if (!trimmedMessages.length) return;

    const now = new Date().toISOString();
    const sessions = readSavedChatSessions(projectId);
    const currentSession: SavedChatSession = {
      id: chatSessionId,
      title: buildChatTitle(trimmedMessages),
      projectId: projectId ?? null,
      provider,
      chatMode,
      activeDrawingId,
      messages: trimmedMessages,
      createdAt: sessions.find((session) => session.id === chatSessionId)?.createdAt || now,
      updatedAt: now,
    };

    const nextSessions = [currentSession, ...sessions.filter((session) => session.id !== chatSessionId)].slice(0, MAX_SAVED_SESSIONS);
    writeSavedChatSessions(projectId, nextSessions);
  }, [messages, projectId, chatSessionId, provider, chatMode, activeDrawingId]);

  const suggestedDrawingTitle = extractSuggestedDrawingTitle(messages);

  const startNewChatSession = React.useCallback(() => {
    setChatSessionId(createChatSessionId());
    setMessages([]);
    setInput('');
    setUploadedImages([]);
    setAttachedFiles([]);
    setDragActive(false);
    setActiveDrawingId(null);
    setReviewSaved(false);
    setSavingReview(false);
    setRenamingDrawing(false);
    pendingReviewRef.current = null;
    autoSendFiredRef.current = false;
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const sessions = readSavedChatSessions(projectId);
    hasLoadedSavedSessionRef.current = true;

    if (!sessions.length) {
      setChatSessionId(createChatSessionId());
      setMessages([]);
      setInput('');
      setUploadedImages([]);
      setAttachedFiles([]);
      setReviewSaved(false);
      setSavingReview(false);
      setRenamingDrawing(false);
      setActiveDrawingId(null);
      return;
    }

    const latest = sessions[0];
    setChatSessionId(latest.id || createChatSessionId());
    setMessages(Array.isArray(latest.messages) ? latest.messages : []);
    setProvider(latest.provider || 'xai');
    setChatMode(latest.chatMode || 'general');
    setActiveDrawingId(typeof latest.activeDrawingId === 'number' ? latest.activeDrawingId : null);
    setInput('');
    setUploadedImages([]);
    setAttachedFiles([]);
    setReviewSaved(false);
    setSavingReview(false);
    setRenamingDrawing(false);
  }, [projectId]);

  useEffect(() => {
    if (!hasLoadedSavedSessionRef.current) return;
    persistCurrentSession();
  }, [messages, provider, chatMode, activeDrawingId, persistCurrentSession]);

  // Check local AI server availability whenever provider switches to local
  useEffect(() => {
    if (provider !== 'local') return;
    setLocalAiStatus('unknown');
    aiApi.getStatus()
      .then((res) => {
        const payload = extractPayload(res);
        const s = payload?.local_ai?.status;
        setLocalAiStatus(s === 'running' ? 'running' : 'unreachable');
      })
      .catch(() => setLocalAiStatus('unreachable'));
  }, [provider]);

  // Subscribe to the aiReviewBus so DrawingViewer can trigger a review
  // without needing any prop changes in the parent chain.
  useEffect(() => {
    const unsubscribe = aiReviewBus.subscribe((req) => {
      persistCurrentSession();
      setChatSessionId(createChatSessionId());
      // Reset chat state for a fresh, focused review session
      setMessages([]);
      const nextProvider = req.provider || 'local';
      const nextMode = req.mode || 'construction_review';
      const nextImages = (req.images?.length
        ? req.images
        : req.dataUrl
          ? [{ name: req.drawingLabel, mime_type: 'image/png', data_url: req.dataUrl }]
          : []
      ).map((image) => ({
        name: image.name || req.drawingLabel,
        mime_type: image.mime_type || 'image/png',
        data_url: image.data_url,
      }));
      setInput(req.context || req.userMessage);
      setProvider(nextProvider);
      setChatMode(nextMode);
      setUploadedImages(nextImages);
      setActiveDrawingId(req.drawingId ?? null);
      setReviewSaved(false);
      pendingReviewRef.current = {
        message: req.context || req.userMessage,
        provider: nextProvider,
        mode: nextMode,
        images: nextImages,
        drawingId: req.drawingId ?? null,
        onSave: req.onSave,
      };
      autoSendFiredRef.current = false;
      setIsOpen(true);
    });
    return unsubscribe;
  }, [persistCurrentSession]);

  // Auto-send the review message once the chat is open and images are populated
  useEffect(() => {
    if (
      isOpen &&
      !isLoading &&
      !autoSendFiredRef.current &&
      pendingReviewRef.current &&
      uploadedImages.length > 0
    ) {
      autoSendFiredRef.current = true;
      const pendingReview = pendingReviewRef.current;
      const { message } = pendingReview;
      pendingReviewRef.current = null;

      const userMsg: ChatMessage = { role: 'user', content: message };
      const assistantIndex = 1; // messages is empty at this point
      setMessages([userMsg, { role: 'assistant', content: '' }]);
      setInput('');
      setIsLoading(true);

      aiApi
        .chatStream(
          {
            message,
            provider: pendingReview.provider,
            mode: pendingReview.mode,
            images: uploadedImages,
            stream: true,
          },
          {
            onChunk: (chunk) => {
              setMessages((prev) => {
                const copy = [...prev];
                if (copy[assistantIndex]) {
                  copy[assistantIndex] = { ...copy[assistantIndex], content: copy[assistantIndex].content + chunk };
                }
                return copy;
              });
            },
            onDone: (reply) => {
              const text = String(reply || '').trim();
              if (text) {
                setMessages((prev) => {
                  const copy = [...prev];
                  if (copy[assistantIndex]) copy[assistantIndex] = { ...copy[assistantIndex], content: text };
                  return copy;
                });
              }
              void Promise.resolve(
                pendingReview.onSave?.({
                  reply: text,
                  provider: pendingReview.provider,
                  mode: pendingReview.mode,
                  images: pendingReview.images,
                  drawingId: pendingReview.drawingId ?? null,
                })
              ).catch(() => undefined);
            },
          }
        )
        .catch(() => {
          // Fallback non-streaming call on SSE failure
          aiApi
            .chat({
              message,
              provider: pendingReview.provider,
              mode: pendingReview.mode,
              images: uploadedImages,
              stream: false,
            })
            .then((res) => {
              const payload = extractPayload(res);
              const reply = String(payload?.reply || payload?.message || 'No response received.');
              setMessages((prev) => {
                const copy = [...prev];
                if (copy[assistantIndex]) copy[assistantIndex] = { ...copy[assistantIndex], content: reply };
                return copy;
              });
              void Promise.resolve(
                pendingReview.onSave?.({
                  reply,
                  provider: pendingReview.provider,
                  mode: pendingReview.mode,
                  images: pendingReview.images,
                  drawingId: pendingReview.drawingId ?? null,
                  payload,
                })
              ).catch(() => undefined);
            })
            .catch(() => {
              setMessages((prev) => {
                const copy = [...prev];
                if (copy[assistantIndex]) {
                  copy[assistantIndex] = { ...copy[assistantIndex], content: 'Local Llama is unavailable. Ensure the llama.cpp server is running on 127.0.0.1:8000.' };
                }
                return copy;
              });
            })
            .finally(() => setIsLoading(false));
        })
        .finally(() => setIsLoading(false));
    }
  }, [isOpen, isLoading, uploadedImages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
      reader.readAsDataURL(file);
    });

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    try {
      const encoded = await Promise.all(
        files.slice(0, 6).map(async (file) => ({
          name: file.name,
          mime_type: file.type || 'image/png',
          data_url: await readFileAsDataUrl(file),
        }))
      );
      setUploadedImages((prev) => [...prev, ...encoded].slice(0, 6));
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const attachIncomingFiles = (files: File[]) => {
    if (!files.length) return;
    const next = files
      .slice(0, 12)
      .map((f) => ({ name: f.name, size: f.size, file: f }));
    setAttachedFiles((prev) => [...prev, ...next].slice(0, 12));
  };

  const handleAttachFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    attachIncomingFiles(files);
    if (fileAttachInputRef.current) {
      fileAttachInputRef.current.value = '';
    }
  };

  const removeAttachedFile = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (provider !== 'xai') return;
    event.preventDefault();
    event.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (provider !== 'xai') return;
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (provider !== 'xai') return;
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
    const files = Array.from(event.dataTransfer.files || []);
    attachIncomingFiles(files);
  };

  const sendMessage = async () => {
    if (isLoading) return;

    const fallbackConstructionPrompt =
      provider === 'local' && uploadedImages.length > 0
        ? 'Please review the uploaded drawing images for California code compliance issues.'
        : '';
    const currentMessage = input.trim() || fallbackConstructionPrompt;
    const hasGrokFiles = provider === 'xai' && attachedFiles.length > 0;

    if (
      provider === 'xai' &&
      !hasGrokFiles &&
      /\battached\s+file(s)?\b|\bupload(ed)?\b/i.test(currentMessage)
    ) {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: currentMessage || 'Please analyze the attached files.' },
        {
          role: 'assistant',
          content:
            'No files are currently attached in this chat. Please attach the PDF again (paperclip or drag/drop), then resend your request.',
        },
      ]);
      setInput('');
      return;
    }

    if (!currentMessage && !hasGrokFiles) return;

    const fileSummary = hasGrokFiles
      ? `\n\nAttached files:\n${attachedFiles.map((f) => `• ${f.name}`).join('\n')}`
      : '';
    const userMsg: ChatMessage = {
      role: 'user',
      content: `${currentMessage || 'Please analyze the attached files.'}${fileSummary}`,
    };
    const assistantIndex = messages.length + 1;
    setMessages((prev) => [...prev, userMsg, { role: 'assistant', content: '' }]);
    setInput('');
    setIsLoading(true);

    try {
      if (hasGrokFiles) {
        const formData = new FormData();
        const attachedNames = attachedFiles.map((f) => f.name).join(', ');
        const fileAwareMessage = [
          `User question: ${currentMessage || 'Please analyze the attached files.'}`,
          `Attached file(s): ${attachedNames || 'Unknown file'}`,
          'Analyze the file content directly and return concrete findings from the document(s).',
        ].join('\n');
        formData.append('message', fileAwareMessage);
        formData.append('provider', 'xai');
        formData.append('mode', 'general');
        formData.append('stream', 'false');
        if (projectId) formData.append('project_id', String(projectId));
        attachedFiles.forEach((entry) => formData.append('files', entry.file, entry.name));

        const res = await aiApi.chatWithFiles(formData);
        const payload = extractPayload(res);
        const reply = extractReplyText(payload) || 'I analyzed the files, but no reply content was returned.';
        setMessages((prev) => {
          const copy = [...prev];
          if (copy[assistantIndex]) {
            copy[assistantIndex] = { ...copy[assistantIndex], content: String(reply) };
          }
          return copy;
        });
        return;
      }

      let finalReply = '';
      await aiApi.chatStream(
        {
          message: currentMessage,
          project_id: projectId,
          provider,
          mode: provider === 'local' && chatMode === 'general' ? 'construction_review' : chatMode,
          images: provider === 'local' ? uploadedImages : [],
          stream: true,
        },
        {
          onChunk: (chunk) => {
            finalReply += chunk;
            setMessages((prev) => {
              const copy = [...prev];
              if (copy[assistantIndex]) {
                copy[assistantIndex] = {
                  ...copy[assistantIndex],
                  content: (copy[assistantIndex].content || '') + chunk,
                };
              }
              return copy;
            });
          },
          onDone: (reply) => {
            const text = String(reply || finalReply || '').trim();
            if (!text) return;
            setMessages((prev) => {
              const copy = [...prev];
              if (copy[assistantIndex]) {
                copy[assistantIndex] = { ...copy[assistantIndex], content: text };
              }
              return copy;
            });
          },
        }
      );

      if (provider === 'local') {
        setUploadedImages([]);
      }
    } catch (err) {
      if (hasGrokFiles) {
        const uploadError = axios.isAxiosError(err)
          ? err.response?.data?.reply ||
            err.response?.data?.message ||
            err.response?.data?.error ||
            err.message
          : err instanceof Error
            ? err.message || 'File analysis failed. Please try the upload again.'
            : 'File analysis failed. Please try the upload again.';

        setMessages((prev) => {
          const copy = [...prev];
          if (copy[assistantIndex]) {
            copy[assistantIndex] = { ...copy[assistantIndex], content: String(uploadError) };
          }
          return copy;
        });
        return;
      }

      try {
        const res = await aiApi.chat({
          message: currentMessage,
          project_id: projectId,
          provider,
          mode: provider === 'local' && chatMode === 'general' ? 'construction_review' : chatMode,
          images: provider === 'local' ? uploadedImages : [],
        });
        const reply = extractReplyText(extractPayload(res)) || 'I received your message but no reply content was returned.';
        setMessages((prev) => {
          const copy = [...prev];
          if (copy[assistantIndex]) {
            copy[assistantIndex] = { ...copy[assistantIndex], content: String(reply) };
          }
          return copy;
        });
      } catch (fallbackErr) {
        const fallbackMessage = axios.isAxiosError(fallbackErr)
          ? fallbackErr.response?.data?.reply ||
            fallbackErr.response?.data?.message ||
            fallbackErr.response?.data?.error ||
            fallbackErr.message
          : 'Sorry, I had trouble connecting. Please try again.';

        setMessages((prev) => {
          const copy = [...prev];
          if (copy[assistantIndex]) {
            copy[assistantIndex] = { ...copy[assistantIndex], content: String(fallbackMessage) };
          }
          return copy;
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <IconButton
        onClick={() => setIsOpen((prev) => !prev)}
        title="Talk to AI Assistant"
        sx={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          width: 60,
          height: 60,
          zIndex: 9999,
          color: '#fff',
          bgcolor: theme.palette.primary.main,
          boxShadow: 8,
          '&:hover': { bgcolor: theme.palette.primary.dark },
        }}
      >
        <ChatIcon />
      </IconButton>

      {isOpen && (
        <Paper
          elevation={10}
          sx={{
            position: 'fixed',
            right: 24,
            bottom: 96,
            width: 380,
            height: 520,
            zIndex: 10000,
            borderRadius: 3,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            border: '1px solid #e5e7eb',
          }}
        >
          <Box
            sx={{
              px: 2,
              py: 1.5,
              bgcolor: theme.palette.primary.main,
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              {chatMode === 'code_assistant' ? '💻 Code AI' : 'AI Assistant'}
            </Typography>
            {projectId ? <Chip size="small" label={`Project ${projectId}`} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,0.2)' }} /> : null}
            <IconButton size="small" onClick={() => setIsOpen(false)} sx={{ color: '#fff' }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Box>

          <Box sx={{ px: 2, py: 1.25, borderBottom: '1px solid #e5e7eb', bgcolor: '#fff' }}>
            <Stack spacing={1}>
              <Stack direction="row" spacing={1} alignItems="center">
                <ToggleButtonGroup
                  size="small"
                  value={provider}
                  exclusive
                  onChange={(_, value: AIProvider | null) => {
                    if (value) setProvider(value);
                  }}
                >
                  <ToggleButton
                    value="xai"
                    sx={{
                      textTransform: 'none',
                      '&.Mui-selected': {
                        backgroundColor: theme.palette.custom.grokAI,
                        color: '#FFFFFF',
                        borderColor: theme.palette.custom.grokAI,
                      },
                      '&.Mui-selected:hover': {
                        backgroundColor: theme.palette.custom.grokAI,
                        filter: 'brightness(0.92)',
                      },
                    }}
                  >
                    Grok (xAI)
                  </ToggleButton>
                  <ToggleButton
                    value="local"
                    sx={{
                      textTransform: 'none',
                      '&.Mui-selected': {
                        backgroundColor: theme.palette.custom.localAI,
                        color: '#FFFFFF',
                        borderColor: theme.palette.custom.localAI,
                      },
                      '&.Mui-selected:hover': {
                        backgroundColor: theme.palette.custom.localAI,
                        filter: 'brightness(0.92)',
                      },
                    }}
                  >
                    Local Llama 4 Scout
                  </ToggleButton>
                </ToggleButtonGroup>
                <OfflineStatusIndicator compact />
                {provider === 'local' && (
                  <Tooltip
                    title={
                      localAiStatus === 'running'
                        ? 'Llama 4 Scout is online'
                        : localAiStatus === 'unreachable'
                        ? 'Local AI server is unreachable – ensure llama.cpp is running on port 8000'
                        : 'Checking local AI status…'
                    }
                  >
                    <Box
                      component="span"
                      sx={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        display: 'inline-block',
                        flexShrink: 0,
                        cursor: 'help',
                        bgcolor:
                          localAiStatus === 'running'
                            ? '#22c55e'
                            : localAiStatus === 'unreachable'
                            ? '#ef4444'
                            : '#f59e0b',
                      }}
                    />
                  </Tooltip>
                )}
              </Stack>

              {/* Mode selector */}
              <Stack direction="row" spacing={0.75} flexWrap="wrap">
                <Chip
                  size="small"
                  label="💬 General"
                  onClick={() => setChatMode('general')}
                  color={chatMode === 'general' ? 'primary' : 'default'}
                  variant={chatMode === 'general' ? 'filled' : 'outlined'}
                />
                <Chip
                  size="small"
                  label="🏗️ Plan Review"
                  onClick={() => { setChatMode('construction_review'); setProvider('local'); }}
                  color={chatMode === 'construction_review' ? 'success' : 'default'}
                  variant={chatMode === 'construction_review' ? 'filled' : 'outlined'}
                />
                <Chip
                  size="small"
                  icon={<CodeIcon sx={{ fontSize: 14 }} />}
                  label="Code AI"
                  onClick={() => setChatMode('code_assistant')}
                  sx={chatMode === 'code_assistant' ? { bgcolor: '#7c3aed', color: '#fff', '& .MuiChip-icon': { color: '#fff' } } : { borderColor: '#7c3aed', color: '#7c3aed', '& .MuiChip-icon': { color: '#7c3aed' } }}
                  variant={chatMode === 'code_assistant' ? 'filled' : 'outlined'}
                />
              </Stack>

              {provider === 'local' ? (
                <>
                  <Chip
                    size="small"
                    label="Fully Local • 5× RTX 3090"
                    color="success"
                    variant="outlined"
                    sx={{ width: 'fit-content' }}
                  />

                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<ImageIcon />}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Upload Images
                    </Button>
                    <Button
                      size="small"
                      color="error"
                      variant="text"
                      startIcon={<DeleteOutlineIcon />}
                      onClick={() => setUploadedImages([])}
                      disabled={!uploadedImages.length}
                    >
                      Clear
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg"
                      multiple
                      hidden
                      onChange={handleImageUpload}
                    />
                  </Stack>

                  {uploadedImages.length ? (
                    <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pb: 0.5 }}>
                      {uploadedImages.map((img, idx) => (
                        <Box
                          key={`${img.name}-${idx}`}
                          component="img"
                          src={img.data_url}
                          alt={img.name}
                          sx={{ width: 58, height: 58, borderRadius: 1, objectFit: 'cover', border: '1px solid #e5e7eb' }}
                        />
                      ))}
                    </Stack>
                  ) : null}

                  <Alert severity="warning" sx={{ py: 0 }}>
                    Image analysis may take 15–45 seconds.
                  </Alert>
                </>
              ) : null}

              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                <Tooltip
                  title={
                    provider === 'xai'
                      ? 'Attach files for Grok (PDF, TXT, CSV, DOCX, images, etc.)'
                      : 'Switch to Grok (xAI) for non-image document attachments'
                  }
                >
                  <span>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<AttachFileIcon />}
                      onClick={() => fileAttachInputRef.current?.click()}
                      disabled={provider !== 'xai'}
                    >
                      Attach Files
                    </Button>
                  </span>
                </Tooltip>
                <input
                  ref={fileAttachInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={handleAttachFileSelect}
                />
                {provider === 'xai' ? (
                  <Typography variant="caption" sx={{ color: '#6b7280' }}>
                    Drag & drop files into the message box.
                  </Typography>
                ) : null}
              </Stack>

              {attachedFiles.length > 0 ? (
                <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pb: 0.5 }}>
                  {attachedFiles.map((entry, idx) => (
                    <Chip
                      key={`${entry.name}-${idx}`}
                      size="small"
                      label={`${entry.name} (${(entry.size / 1024 / 1024).toFixed(1)} MB)`}
                      onDelete={() => removeAttachedFile(idx)}
                      color={provider === 'xai' ? 'primary' : 'default'}
                      variant="outlined"
                    />
                  ))}
                </Stack>
              ) : null}
            </Stack>
          </Box>

          <Box sx={{ flex: 1, p: 2, overflowY: 'auto', bgcolor: '#f8fafc' }}>
            <Stack spacing={1.5}>
              {messages.map((msg, index) => (
                <Box
                  key={`${msg.role}-${index}`}
                  sx={{
                    display: 'flex',
                    justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  }}
                >
                  <Box
                    sx={{
                      maxWidth: '80%',
                      px: 1.5,
                      py: 1.25,
                      borderRadius: 2,
                      bgcolor: msg.role === 'user' ? theme.palette.primary.main : '#fff',
                      color: msg.role === 'user' ? '#fff' : '#111827',
                      border: msg.role === 'assistant' ? '1px solid #e5e7eb' : 'none',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {msg.role === 'assistant' ? (
                      <Box
                        sx={{ '& p': { my: 0.5 }, '& ul, & ol': { pl: 2.5, my: 0.5 }, '& code': { fontFamily: 'monospace', bgcolor: '#f1f5f9', px: 0.5, borderRadius: 0.5 }, '& pre': { overflowX: 'auto', bgcolor: '#0f172a', color: '#f8fafc', p: 1, borderRadius: 1 } }}
                        dangerouslySetInnerHTML={{ __html: renderSimpleMarkdown(msg.content || '') }}
                      />
                    ) : (
                      <Typography variant="body2">{msg.content}</Typography>
                    )}
                  </Box>
                </Box>
              ))}
              {isLoading && (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#6b7280' }}>
                  <CircularProgress size={14} />
                  <Typography variant="caption">
                    {chatMode === 'code_assistant'
                      ? 'Code AI is writing…'
                      : provider === 'local' && uploadedImages.length > 0
                      ? 'Analyzing drawing with Llama 4 Scout… This may take 15–45 seconds'
                      : provider === 'local'
                      ? 'Local Llama is analyzing…'
                      : attachedFiles.length > 0
                      ? 'Grok is analyzing attached files…'
                      : 'Grok is thinking…'}
                  </Typography>
                </Box>
              )}
              <div ref={messagesEndRef} />
            </Stack>
          </Box>

          {/* Save Review strip – only shown after a drawing review completes */}
          {activeDrawingId !== null &&
            messages.length > 0 &&
            !isLoading &&
            messages[messages.length - 1].role === 'assistant' &&
            messages[messages.length - 1].content ? (
            <Box sx={{ px: 1.5, py: 0.75, borderTop: '1px solid #e5e7eb', bgcolor: '#faf5ff' }}>
              {reviewSaved ? (
                <Typography variant="caption" sx={{ color: '#16a34a', display: 'block', textAlign: 'center' }}>
                  ✓ Review saved to drawing record
                </Typography>
              ) : (
                <Button
                  size="small"
                  variant="outlined"
                  fullWidth
                  onClick={() => {
                    const lastAI = [...messages].reverse().find((m) => m.role === 'assistant' && m.content);
                    if (!lastAI || activeDrawingId === null) return;
                    setSavingReview(true);
                    const labelGuess = messages[0]?.content?.split(' for compliance')[0]?.replace('Please review ', '') || 'Drawing';
                    aiApi
                      .saveReview({ drawing_id: activeDrawingId, review_text: lastAI.content, drawing_label: labelGuess })
                      .then(() => setReviewSaved(true))
                      .catch(() => {/* silent – user can retry */})
                      .finally(() => setSavingReview(false));
                  }}
                  disabled={savingReview}
                  startIcon={savingReview ? <CircularProgress size={12} /> : <SaveReviewIcon fontSize="small" />}
                  sx={{ textTransform: 'none', borderColor: '#7C3AED', color: '#7C3AED', '&:hover': { borderColor: '#6D28D9', bgcolor: '#f5f3ff' } }}
                >
                  {savingReview ? 'Saving…' : 'Save Review to Drawing'}
                </Button>
              )}
            </Box>
          ) : null}

          <Box sx={{ p: 1.5, borderTop: '1px solid #e5e7eb', bgcolor: '#fff' }}>
            <Stack direction="row" spacing={1}>
                  {activeDrawingId !== null && projectId && suggestedDrawingTitle ? (
                    <Button
                      size="small"
                      variant="outlined"
                      fullWidth
                      onClick={() => {
                        if (!projectId || activeDrawingId === null || !suggestedDrawingTitle) return;
                        setRenamingDrawing(true);
                        aiApi.renameDrawing({
                          project_id: projectId,
                          drawing_id: activeDrawingId,
                          drawing_name: suggestedDrawingTitle,
                        })
                          .then(() => {
                            setMessages((prev) => [
                              ...prev,
                              {
                                role: 'assistant',
                                content: `Renamed drawing to "${suggestedDrawingTitle}".`,
                              },
                            ]);
                            setReviewSaved(true);
                          })
                          .catch(() => {
                            setMessages((prev) => [
                              ...prev,
                              {
                                role: 'assistant',
                                content: 'Unable to rename the drawing right now.',
                              },
                            ]);
                          })
                          .finally(() => setRenamingDrawing(false));
                      }}
                      disabled={renamingDrawing}
                      sx={{ mt: 0.75, textTransform: 'none', borderColor: '#2563eb', color: '#2563eb', '&:hover': { borderColor: '#1d4ed8', bgcolor: '#eff6ff' } }}
                    >
                      {renamingDrawing ? 'Renaming…' : `Rename Drawing to: ${suggestedDrawingTitle}`}
                    </Button>
                  ) : null}
              <TextField
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                size="small"
                fullWidth
                placeholder={chatMode === 'code_assistant'
                  ? 'Ask Code AI to build a feature, fix a bug, wire up an endpoint…'
                  : provider === 'local'
                  ? 'Ask for plan/code review, upload drawing images...'
                  : (projectId ? 'Ask about this project, specs, submittals... (drag files here)' : 'Ask about projects, specs, submittals... (drag files here)')}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                sx={
                  provider === 'xai' && dragActive
                    ? {
                        '& .MuiOutlinedInput-root': {
                          bgcolor: '#eff6ff',
                          outline: '2px dashed #2563eb',
                          outlineOffset: '2px',
                        },
                      }
                    : undefined
                }
              />
              <Button
                variant="contained"
                onClick={sendMessage}
                disabled={
                  isLoading ||
                  (!input.trim() &&
                    !(provider === 'local' && uploadedImages.length > 0) &&
                    !(provider === 'xai' && attachedFiles.length > 0))
                }
                sx={{ minWidth: 84 }}
              >
                Send
              </Button>
            </Stack>
          </Box>
        </Paper>
      )}
    </>
  );
};

export default ChatBot;
