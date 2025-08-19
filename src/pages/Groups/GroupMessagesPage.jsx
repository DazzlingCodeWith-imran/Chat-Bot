 import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Button, Spinner, Form, Modal, Container, Row, Col, Toast, OverlayTrigger, Popover } from 'react-bootstrap';
import { getGroupMessages, getGroups } from '../../Services/api.js';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import { toast } from 'react-toastify';
import './GroupMessagesPage.css';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://chatsupport.fskindia.com';
const WS_URL = import.meta.env.VITE_WS_BASE_URL || 'wss://chatsupport.fskindia.com';

const GroupMessagesPage = () => {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const location = useLocation();
  const [messages, setMessages] = useState([]);
  const [pendingMessages, setPendingMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, messageId: null });
  const [editModal, setEditModal] = useState({ isOpen: false, messageId: null, content: '' });
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [typingUsers, setTypingUsers] = useState([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const messagesEndRef = useRef(null);
  const socketRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const token = localStorage.getItem('accessToken');
  const userId = localStorage.getItem('userId');
  const currentUserId = userId && !isNaN(parseInt(userId, 10)) ? parseInt(userId, 10) : null;
  const [group, setGroup] = useState({
    name: location.state?.groupName || 'Unnamed Group',
    avatar_url: location.state?.avatar_url || null,
  });

  const MAX_STORED_MESSAGES = 1000;
  const reactionEmojis = ['👍', '❤️', '😂', '😮', '😢'];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const sortMessages = (messages) => {
    return messages.sort((a, b) => {
      const timeA = a.created_at
        ? new Date(a.created_at).getTime()
        : a.temp_id
        ? parseInt(a.temp_id.split('-')[1])
        : 0;
      const timeB = b.created_at
        ? new Date(b.created_at).getTime()
        : b.temp_id
        ? parseInt(b.temp_id.split('-')[1])
        : 0;
      return timeA - timeB;
    });
  };

  const fetchMessagesWithRetry = async (groupId, retries = 3, delay = 1000) => {
    for (let i = 0; i < retries; i++) {
      try {
        const backendMessages = await getGroupMessages(groupId);
        console.log('Fetched Messages (Retry', i, '):', backendMessages);
        return Array.isArray(backendMessages) ? backendMessages : [];
      } catch (err) {
        console.error('Fetch Messages Retry', i, 'Error:', err);
        if (i < retries - 1) {
          await new Promise((resolve) => setTimeout(resolve, delay));
        } else {
          throw err;
        }
      }
    }
  };

  useEffect(() => {
    if (!token || !userId || !currentUserId || !groupId || isNaN(groupId)) {
      setError('Please login again.');
      setLoading(false);
      navigate('/auth-login');
      return;
    }

    const fetchData = async () => {
      try {
        setLoading(true);
        const storedMessages = localStorage.getItem(`group_${groupId}_messages`);
        let localMessages = [];
        if (storedMessages) {
          try {
            localMessages = JSON.parse(storedMessages);
            if (!Array.isArray(localMessages)) localMessages = [];
            console.log('Loaded from localStorage:', localMessages);
            setMessages(sortMessages(localMessages));
          } catch (e) {
            console.error('Error parsing localStorage messages:', e);
          }
        }

        const groups = await getGroups();
        console.log('Fetched Groups:', groups);
        const currentGroup = groups.find((g) => g.id === parseInt(groupId));
        if (currentGroup) {
          setGroup({
            name: currentGroup.name || location.state?.groupName || 'Unnamed Group',
            avatar_url: currentGroup.avatar_url || location.state?.avatar_url || null,
          });
          console.log('Group Data Set:', {
            name: currentGroup.name,
            avatar_url: currentGroup.avatar_url,
          });
        } else {
          console.warn('Group not found in API response for groupId:', groupId);
        }

        const backendMessages = await fetchMessagesWithRetry(groupId);
        const allMessages = backendMessages.map((msg) => ({
          ...msg,
          id: msg.id, // Ensure id is set
          message: msg.message || msg.content || 'Empty message',
          content: msg.message || msg.content || 'Empty message',
          reactions: msg.reactions || [],
          is_edited: msg.is_edited || false,
        }));
        console.log('All Backend Messages:', allMessages);

        setMessages((prev) => {
          const mergedMessages = [
            ...pendingMessages.filter((pm) => !allMessages.some((bm) => bm.id === pm.id)),
            ...localMessages.filter((lm) => !allMessages.some((bm) => bm.id === lm.id)),
            ...allMessages,
          ];
          const uniqueMessages = Array.from(
            new Map(mergedMessages.map((msg) => [msg.id || msg.temp_id, msg])).values()
          );
          const sortedMessages = sortMessages(uniqueMessages);
          console.log('Merged and Sorted Messages:', sortedMessages);
          localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
          return sortedMessages;
        });

        setError(null);
        scrollToBottom();
      } catch (err) {
        console.error('Fetch Data Error:', err);
        setError(err.message || 'Failed to load messages.');
        if (err.response?.status === 401) {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('userId');
          navigate('/auth-login');
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [groupId, token, userId, currentUserId, navigate, location.state]);

  useEffect(() => {
    if (!token || !currentUserId || !groupId) return;

    const connectWebSocket = (retryCount = 0, maxRetries = 5) => {
      socketRef.current = new WebSocket(`${WS_URL}/groups/ws/${groupId}/${token}`);

      socketRef.current.onopen = () => {
        setConnectionStatus('connected');
        setError(null);
        console.log('WebSocket connected');
      };

      socketRef.current.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          console.log('WebSocket Message Received:', data);
          if (data.type === 'group_message') {
            const message = data.data;
            if (!message.group_id || !message.content) {
              throw new Error('Invalid group message format');
            }
            setMessages((prev) => {
              const newMessages = [...prev.filter((m) => m.id !== message.id && m.temp_id !== message.temp_id), message];
              const sortedMessages = sortMessages(newMessages);
              localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
              return sortedMessages;
            });
            setPendingMessages((prev) => prev.filter((pm) => pm.temp_id !== message.temp_id));
            scrollToBottom();
          } else if (data.type === 'typing') {
            const { user_id, status } = data.data;
            if (status === 'started') {
              setTypingUsers((prev) => [...new Set([...prev, user_id])]);
            } else if (status === 'stopped') {
              setTypingUsers((prev) => prev.filter((id) => id !== user_id));
            }
          } else if (data.type === 'reaction') {
            const { message_id, user_id, emoji, action } = data.data;
            setMessages((prev) => {
              const newMessages = prev.map((msg) => {
                if (msg.id === message_id || msg.temp_id === message_id) {
                  const reactions = [...(msg.reactions || [])];
                  const reactionIndex = reactions.findIndex((r) => r.emoji === emoji);
                  if (action === 'add') {
                    if (reactionIndex >= 0) {
                      if (!reactions[reactionIndex].user_ids.includes(user_id)) {
                        reactions[reactionIndex].user_ids.push(user_id);
                        reactions[reactionIndex].count += 1;
                      }
                    } else {
                      reactions.push({ emoji, user_ids: [user_id], count: 1 });
                    }
                  } else if (reactionIndex >= 0) {
                    reactions[reactionIndex].user_ids = reactions[reactionIndex].user_ids.filter((id) => id !== user_id);
                    reactions[reactionIndex].count -= 1;
                    if (reactions[reactionIndex].count === 0) {
                      reactions.splice(reactionIndex, 1);
                    }
                  }
                  return { ...msg, reactions };
                }
                return msg;
              });
              const sortedMessages = sortMessages(newMessages);
              localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
              return sortedMessages;
            });
          } else if (data.type === 'edit_message') {
            const { message_id, content } = data.data;
            setMessages((prev) => {
              const newMessages = prev.map((msg) => {
                if (msg.id === message_id || msg.temp_id === message_id) {
                  return { ...msg, message: content, content, is_edited: true };
                }
                return msg;
              });
              const sortedMessages = sortMessages(newMessages);
              localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
              return sortedMessages;
            });
          } else if (data.type === 'delete_message') {
            const { message_id } = data.data;
            setMessages((prev) => {
              const newMessages = prev.map((msg) => {
                if (msg.id === message_id || msg.temp_id === message_id) {
                  return { ...msg, message: 'Message has been deleted', content: 'Message has been deleted', attachment: null, reactions: [] };
                }
                return msg;
              });
              const sortedMessages = sortMessages(newMessages);
              localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
              return sortedMessages;
            });
            setPendingMessages((prev) => prev.filter((pm) => pm.id !== message_id && pm.temp_id !== message_id));
          } else {
            console.warn('Unhandled WebSocket message type:', data.type);
          }
        } catch (err) {
          console.error('WebSocket message error:', err, 'Data:', event.data);
          toast.error('Received invalid message from server.');
        }
      };

      socketRef.current.onerror = () => {
        setConnectionStatus('disconnected');
        setError('WebSocket connection failed.');
        setTimeout(() => setError(null), 5000);
      };

      socketRef.current.onclose = () => {
        setConnectionStatus('reconnecting');
        if (retryCount < maxRetries) {
          setTimeout(() => connectWebSocket(retryCount + 1, maxRetries), 3000 * (retryCount + 1));
        } else {
          setError('Max reconnection attempts reached.');
          setConnectionStatus('disconnected');
        }
      };
    };

    connectWebSocket();
    return () => socketRef.current?.close();
  }, [groupId, token, currentUserId]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target)) {
        setShowEmojiPicker(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSendMessage = async (e, retryCount = 0, maxRetries = 2) => {
    e.preventDefault();
    if (!messageText.trim()) {
      setError('Please enter a message.');
      setTimeout(() => setError(null), 5000);
      return;
    }
    if (messageText.length > 500) {
      setError('Message cannot exceed 500 characters.');
      setTimeout(() => setError(null), 5000);
      return;
    }

    setSubmitting(true);
    const tempId = `temp-${Date.now()}`;
    const messageData = {
      group_id: parseInt(groupId),
      sender_id: currentUserId,
      message: messageText.trim(),
      content: messageText.trim(),
      message_type: 'text',
      created_at: new Date().toISOString(),
      user: { first_name: 'You', last_name: '' },
      reactions: [],
      temp_id: tempId,
    };

    try {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        console.log('Sending WebSocket Message:', { type: 'group_message', data: messageData });
        socketRef.current.send(JSON.stringify({ type: 'group_message', data: messageData }));
        setPendingMessages((prev) => {
          const updatedPending = [...prev, { ...messageData, id: tempId }];
          console.log('Pending Messages Updated:', updatedPending);
          return updatedPending;
        });
        setMessages((prev) => {
          const newMessages = [...prev, { ...messageData, id: tempId }];
          const sortedMessages = sortMessages(newMessages);
          console.log('Messages State Updated with New Message:', sortedMessages);
          localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
          return sortedMessages;
        });
        setMessageText('');
        setSuccess('Message sent!');
        scrollToBottom();
        setTimeout(() => setSuccess(null), 3000);

        setTimeout(async () => {
          if (pendingMessages.some((pm) => pm.temp_id === tempId)) {
            console.warn('WebSocket confirmation not received for tempId:', tempId);
            const backendMessages = await fetchMessagesWithRetry(groupId);
            setMessages((prev) => {
              const mergedMessages = [
                ...pendingMessages.filter((pm) => !backendMessages.some((bm) => bm.id === pm.id)),
                ...prev.filter((msg) => !backendMessages.some((bm) => bm.id === msg.id)),
                ...backendMessages.map((msg) => ({
                  ...msg,
                  id: msg.id,
                  message: msg.message || msg.content || 'Empty message',
                  content: msg.message || msg.content || 'Empty message',
                  reactions: msg.reactions || [],
                  is_edited: msg.is_edited || false,
                })),
              ];
              const uniqueMessages = Array.from(
                new Map(mergedMessages.map((msg) => [msg.id || msg.temp_id, msg])).values()
              );
              const sortedMessages = sortMessages(uniqueMessages);
              console.log('Messages after Timeout Sync:', sortedMessages);
              localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
              return sortedMessages;
            });
            setPendingMessages((prev) => prev.filter((pm) => pm.temp_id !== tempId));
          }
        }, 5000);
      } else {
        throw new Error('WebSocket not connected.');
      }
    } catch (err) {
      console.error('Send Message Error:', err);
      if (retryCount < maxRetries && err.message.includes('WebSocket')) {
        console.log(`Retrying send message (${retryCount + 1}/${maxRetries})...`);
        setTimeout(() => handleSendMessage(e, retryCount + 1, maxRetries), 2000);
      } else {
        setError(err.message || 'Failed to send message.');
        setTimeout(() => setError(null), 5000);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileUpload = async () => {
    if (!file) {
      setError('Please select a file.');
      setTimeout(() => setError(null), 5000);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('File size exceeds 5MB limit.');
      setTimeout(() => setError(null), 5000);
      return;
    }
    setSubmitting(true);
    try {
      const toBase64 = (file) =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = (error) => reject(error);
        });
      const base64Content = await toBase64(file);
      const tempId = `temp-${Date.now()}`;
      const messageData = {
        type: 'message_with_attachment',
        sender_id: currentUserId,
        recipient_id: parseInt(groupId),
        content: 'File uploaded',
        attachment: {
          filename: file.name,
          content: base64Content,
        },
        temp_id: tempId,
        created_at: new Date().toISOString(),
        user: { first_name: 'You', last_name: '' },
        reactions: [],
      };
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        console.log('Sending WebSocket File Message:', messageData);
        socketRef.current.send(JSON.stringify(messageData));
        setPendingMessages((prev) => {
          const updatedPending = [
            ...prev,
            {
              id: tempId,
              group_id: parseInt(groupId),
              sender_id: currentUserId,
              message: 'File uploaded',
              attachment: URL.createObjectURL(file),
              message_type: 'file',
              created_at: new Date().toISOString(),
              user: { first_name: 'You', last_name: '' },
              reactions: [],
              temp_id: tempId,
            },
          ];
          console.log('Pending Messages Updated:', updatedPending);
          return updatedPending;
        });
        setMessages((prev) => {
          const newMessages = [
            ...prev,
            {
              id: tempId,
              group_id: parseInt(groupId),
              sender_id: currentUserId,
              message: 'File uploaded',
              attachment: URL.createObjectURL(file),
              message_type: 'file',
              created_at: new Date().toISOString(),
              user: { first_name: 'You', last_name: '' },
              reactions: [],
              temp_id: tempId,
            },
          ];
          const sortedMessages = sortMessages(newMessages);
          console.log('Messages State Updated with File Message:', sortedMessages);
          localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
          return sortedMessages;
        });
        setFile(null);
        setSuccess('File uploaded and sent!');
        scrollToBottom();
        setTimeout(() => setSuccess(null), 3000);

        setTimeout(async () => {
          if (pendingMessages.some((pm) => pm.temp_id === tempId)) {
            console.warn('WebSocket confirmation not received for file tempId:', tempId);
            const backendMessages = await fetchMessagesWithRetry(groupId);
            setMessages((prev) => {
              const mergedMessages = [
                ...pendingMessages.filter((pm) => !backendMessages.some((bm) => bm.id === pm.id)),
                ...prev.filter((msg) => !backendMessages.some((bm) => bm.id === msg.id)),
                ...backendMessages.map((msg) => ({
                  ...msg,
                  id: msg.id,
                  message: msg.message || msg.content || 'Empty message',
                  content: msg.message || msg.content || 'Empty message',
                  reactions: msg.reactions || [],
                  is_edited: msg.is_edited || false,
                })),
              ];
              const uniqueMessages = Array.from(
                new Map(mergedMessages.map((msg) => [msg.id || msg.temp_id, msg])).values()
              );
              const sortedMessages = sortMessages(uniqueMessages);
              console.log('Messages after File Timeout Sync:', sortedMessages);
              localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
              return sortedMessages;
            });
            setPendingMessages((prev) => prev.filter((pm) => pm.temp_id !== tempId));
          }
        }, 5000);
      } else {
        throw new Error('WebSocket not connected.');
      }
    } catch (err) {
      console.error('File Upload Error:', err);
      setError(err.message || 'Failed to upload file.');
      setTimeout(() => setError(null), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTyping = () => {
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) return;
    socketRef.current.send(
      JSON.stringify({
        type: 'typing',
        data: {
          user_id: currentUserId,
          group_id: parseInt(groupId),
          status: 'started',
        },
      })
    );
    setTimeout(() => {
      socketRef.current?.send(
        JSON.stringify({
          type: 'typing',
          data: {
            user_id: currentUserId,
            group_id: parseInt(groupId),
            status: 'stopped',
          },
        })
      );
    }, 3000);
  };

  const openDeleteModal = (messageId) => {
    console.log('Opening Delete Modal for messageId:', messageId);
    setDeleteModal({ isOpen: true, messageId });
  };

  const closeDeleteModal = () => {
    setDeleteModal({ isOpen: false, messageId: null });
  };

  const handleDeleteMessage = async () => {
    const { messageId } = deleteModal;
    console.log('Deleting messageId:', messageId);
    if (!messageId) {
      setError('Cannot delete this message.');
      setTimeout(() => setError(null), 5000);
      closeDeleteModal();
      return;
    }
    setSubmitting(true);
    try {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: 'delete_message',
            data: {
              message_id: messageId,
              group_id: parseInt(groupId),
            },
          })
        );
        setMessages((prev) => {
          const newMessages = prev.map((msg) => {
            if (msg.id === messageId || msg.temp_id === messageId) {
              return { ...msg, message: 'Message has been deleted', content: 'Message has been deleted', attachment: null, reactions: [] };
            }
            return msg;
          });
          const sortedMessages = sortMessages(newMessages);
          console.log('Messages State Updated with Delete:', sortedMessages);
          localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
          return sortedMessages;
        });
        setPendingMessages((prev) => {
          const updatedPending = prev.filter((pm) => pm.id !== messageId && pm.temp_id !== messageId);
          console.log('Pending Messages Updated after Delete:', updatedPending);
          return updatedPending;
        });
        setSuccess('Message deleted successfully!');
        setTimeout(() => setSuccess(null), 3000);
      } else {
        throw new Error('WebSocket not connected.');
      }
    } catch (err) {
      console.error('Delete Message Error:', err);
      setError(err.message || 'Failed to delete message.');
      setTimeout(() => setError(null), 5000);
    } finally {
      closeDeleteModal();
      setSubmitting(false);
    }
  };

  const openEditModal = (messageId, currentContent) => {
    console.log('Opening Edit Modal for messageId:', messageId);
    setEditModal({ isOpen: true, messageId, content: currentContent });
  };

  const closeEditModal = () => {
    setEditModal({ isOpen: false, messageId: null, content: '' });
  };

  const handleEditMessage = async () => {
    const { messageId, content } = editModal;
    console.log('Editing messageId:', messageId, 'Content:', content);
    if (!messageId) {
      setError('Cannot edit this message.');
      setTimeout(() => setError(null), 5000);
      closeEditModal();
      return;
    }
    if (!content.trim()) {
      setError('Message cannot be empty.');
      setTimeout(() => setError(null), 5000);
      return;
    }
    if (content.length > 500) {
      setError('Message cannot exceed 500 characters.');
      setTimeout(() => setError(null), 5000);
      return;
    }

    setSubmitting(true);
    try {
      if (socketRef.current?.readyState === WebSocket.OPEN) {
        socketRef.current.send(
          JSON.stringify({
            type: 'edit_message',
            data: {
              message_id: messageId,
              group_id: parseInt(groupId),
              content: content.trim(),
            },
          })
        );
        setMessages((prev) => {
          const newMessages = prev.map((msg) => {
            if (msg.id === messageId || msg.temp_id === messageId) {
              return { ...msg, message: content.trim(), content: content.trim(), is_edited: true };
            }
            return msg;
          });
          const sortedMessages = sortMessages(newMessages);
          console.log('Messages State Updated with Edit:', sortedMessages);
          localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
          return sortedMessages;
        });
        setSuccess('Message edited successfully!');
        setTimeout(() => setSuccess(null), 3000);
      } else {
        throw new Error('WebSocket not connected.');
      }
    } catch (err) {
      console.error('Edit Message Error:', err);
      setError(err.message || 'Failed to edit message.');
      setTimeout(() => setError(null), 5000);
    } finally {
      closeEditModal();
      setSubmitting(false);
    }
  };

  const handleReaction = (messageId, emoji) => {
    console.log('Adding reaction to messageId:', messageId, 'Emoji:', emoji);
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      setError('WebSocket not connected. Reaction not sent.');
      setTimeout(() => setError(null), 5000);
      return;
    }
    const message = messages.find((msg) => msg.id === messageId || msg.temp_id === messageId);
    const reaction = message?.reactions?.find((r) => r.emoji === emoji);
    const hasReacted = reaction?.user_ids?.includes(currentUserId);
    const action = hasReacted ? 'remove' : 'add';
    socketRef.current.send(
      JSON.stringify({
        type: 'reaction',
        data: {
          message_id: messageId,
          user_id: currentUserId,
          emoji,
          action,
        },
      })
    );
    setMessages((prev) => {
      const newMessages = prev.map((msg) => {
        if (msg.id === messageId || msg.temp_id === messageId) {
          const reactions = [...(msg.reactions || [])];
          const reactionIndex = reactions.findIndex((r) => r.emoji === emoji);
          if (action === 'add') {
            if (reactionIndex >= 0) {
              if (!reactions[reactionIndex].user_ids.includes(currentUserId)) {
                reactions[reactionIndex].user_ids.push(currentUserId);
                reactions[reactionIndex].count += 1;
              }
            } else {
              reactions.push({
                emoji,
                user_ids: [currentUserId],
                count: 1,
              });
            }
          } else if (reactionIndex >= 0) {
            reactions[reactionIndex].user_ids = reactions[reactionIndex].user_ids.filter(
              (id) => id !== currentUserId
            );
            reactions[reactionIndex].count -= 1;
            if (reactions[reactionIndex].count === 0) {
              reactions.splice(reactionIndex, 1);
            }
          }
          return { ...msg, reactions };
        }
        return msg;
      });
      const sortedMessages = sortMessages(newMessages);
      console.log('Messages State Updated with Reaction:', sortedMessages);
      localStorage.setItem(`group_${groupId}_messages`, JSON.stringify(sortedMessages.slice(-MAX_STORED_MESSAGES)));
      return sortedMessages;
    });
    setSuccess(`Reaction ${action === 'add' ? 'added' : 'removed'}!`);
    setTimeout(() => setSuccess(null), 3000);
  };

  const formatTimestamp = (timestamp) => {
    if (!timestamp) return 'Unknown';
    try {
      const date = new Date(timestamp);
      if (isNaN(date.getTime())) return 'Invalid timestamp';
      return date.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return 'Unknown';
    }
  };

  const getInitials = (firstName, lastName) => {
    const firstInitial = firstName ? firstName.charAt(0).toUpperCase() : '';
    const lastInitial = lastName ? lastName.charAt(0).toUpperCase() : '';
    return `${firstInitial}${lastInitial}` || 'U';
  };

  const getGroupInitials = (name) => {
    if (!name || typeof name !== 'string') return 'G';
    const words = name.trim().split(/\s+/);
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
    return words
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join('');
  };

  const renderActionPopover = (messageId, isOwnMessage, currentContent, isDeleted) => {
    console.log('Rendering popover for messageId:', messageId);
    return (
      <Popover id={`action-popover-${messageId}`}>
        <Popover.Body className="action-buttons">
          <div className="reaction-picker">
            {reactionEmojis.map((emoji) => (
              <span
                key={emoji}
                className="reaction-emoji"
                onClick={() => handleReaction(messageId, emoji)}
                role="button"
                aria-label={`Add ${emoji} reaction`}
              >
                {emoji}
              </span>
            ))}
          </div>
          {isOwnMessage && (
            <>
              <Button
                variant="link"
                className="p-0 text-primary edit-button"
                onClick={() => openEditModal(messageId, currentContent)}
                disabled={submitting || isDeleted}
                aria-label="Edit this message"
              >
                <i className="bi bi-pencil fs-6" aria-hidden="true"></i>
              </Button>
              <Button
                variant="link"
                className="p-0 text-danger delete-button"
                onClick={() => openDeleteModal(messageId)}
                disabled={submitting || isDeleted}
                aria-label="Delete this message"
              >
                <i className="bi bi-trash fs-6" aria-hidden="true"></i>
              </Button>
            </>
          )}
        </Popover.Body>
      </Popover>
    );
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100 bg-light">
        <Spinner
          animation="border"
          style={{ color: '#816bff', width: '3rem', height: '3rem' }}
          role="status"
        />
        <span className="ms-3">Loading...</span>
      </div>
    );
  }

  return (
    <div className="d-flex flex-column vh-100 bg-light" style={{ marginTop: '60px' }}>
      <header className="topbar">
        <Container fluid>
          <Row className="align-items-center">
            <Col xs="auto">
              <div className="topbar-logo" aria-label={`Logo for ${group.name}`}>
                {group.avatar_url ? (
                  <img src={group.avatar_url} alt={group.name} />
                ) : (
                  getGroupInitials(group.name)
                )}
              </div>
            </Col>
            <Col>
              <div className="d-flex flex-column">
                <div className="d-flex align-items-center">
                  <strong>{group.name}</strong>
                </div>
                <div className="status-online" aria-label="Group status">
                  <span className="status-dot"></span>Online
                </div>
              </div>
            </Col>
            <Col xs={12} className="mt-1">
              <div className="group-chat-text">Group Chat</div>
            </Col>
          </Row>
        </Container>
      </header>

      <main className="flex-grow-1 overflow-auto p-3 bg-light">
        <Container fluid>
          {console.log('Rendering messages, length:', messages.length)}
          {messages.length === 0 ? (
            <div className="text-center text-muted py-5">
              <i className="bi bi-chat fs-1" aria-hidden="true"></i>
              <p>No messages yet.</p>
            </div>
          ) : (
            messages.map((message) => {
              const isOwnMessage = message.sender_id === currentUserId;
              const isDeleted = message.message === 'Message has been deleted';
              const messageId = message.id || message.temp_id;
              console.log('Rendering message:', { id: message.id, temp_id: message.temp_id, messageId });
              return (
                <div
                  key={messageId}
                  className={`mb-3 d-flex ${isOwnMessage ? 'justify-content-end' : 'justify-content-start'} align-items-start`}
                >
                  {!isOwnMessage && (
                    <div className="message-logo" aria-label={`Avatar for ${message.user?.first_name || 'User'}`}>
                      {getInitials(message.user?.first_name, message.user?.last_name)}
                    </div>
                  )}
                  <div className="d-flex flex-column">
                    <div className="message-container">
                      <OverlayTrigger
                        trigger="click"
                        placement="top"
                        overlay={renderActionPopover(messageId, isOwnMessage, message.message, isDeleted)}
                        rootClose
                      >
                        <div
                          className={`message-bubble rounded-3 p-2 ${isOwnMessage ? 'current-user-bg' : 'bg-white text-dark'} ${isDeleted ? 'deleted-message' : ''} ${message.is_edited ? 'edited-message' : ''}`}
                          style={{ maxWidth: '75%', cursor: 'pointer' }}
                        >
                          <div>
                            {message.message || 'Empty message'}
                            {message.is_edited && <span className="edited-label text-success">(edited)</span>}
                          </div>
                          {message.attachment && (
                            <div className="attachment-container">
                              <a
                                href={message.attachment}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`text-${isOwnMessage ? 'light' : 'primary'}`}
                                aria-label="View attachment"
                              >
                                View Attachment
                              </a>
                            </div>
                          )}
                        </div>
                      </OverlayTrigger>
                    </div>
                    <div className={`message-meta ${isOwnMessage ? 'justify-content-end' : 'justify-content-start'}`}>
                      <small className="text-muted">
                        {isOwnMessage
                          ? 'You'
                          : `${message.user?.first_name || 'User'} ${message.user?.last_name || ''}`}
                      </small>
                      <small className="text-muted">{formatTimestamp(message.created_at)}</small>
                    </div>
                    {message.reactions?.length > 0 && (
                      <div className={`reaction-container ${isOwnMessage ? 'justify-content-end' : 'justify-content-start'}`}>
                        {message.reactions.map((reaction) => (
                          <span
                            key={reaction.emoji}
                            className={`reaction ${reaction.user_ids.includes(currentUserId) ? 'active' : ''}`}
                            onClick={() => handleReaction(messageId, reaction.emoji)}
                            role="button"
                            aria-label={`Toggle ${reaction.emoji} reaction`}
                          >
                            {reaction.emoji}
                            <span className="reaction-count">{reaction.count}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </Container>
      </main>

      <footer className="bg-white p-3 border-top border-secondary">
        {typingUsers.length > 0 && (
          <small className="text-muted d-block mb-2">
            {typingUsers.length} user{typingUsers.length > 1 ? 's' : ''} typing...
          </small>
        )}
        <Form onSubmit={handleSendMessage}>
          <Row className="g-2 align-items-center">
            <Col>
              <div className="position-relative">
                <Form.Control
                  type="text"
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  onKeyDown={handleTyping}
                  placeholder="Type your message..."
                  className="rounded-pill bg-light border-0 text-dark"
                  disabled={submitting}
                  maxLength={500}
                  aria-label="Type a message"
                />
                <button
                  type="button"
                  className="position-absolute end-0 top-0 border-0 bg-transparent me-2 h-100"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  aria-label="Toggle emoji picker"
                >
                  <i className="bi bi-emoji-smile fs-5"></i>
                </button>
                {showEmojiPicker && (
                  <div className="emoji-picker-container" ref={emojiPickerRef}>
                    <div className="bg-white p-2 rounded shadow">
                      <div className="d-flex flex-wrap" style={{ width: '200px' }}>
                        {reactionEmojis.map((emoji) => (
                          <span
                            key={emoji}
                            className="emoji-trigger"
                            onClick={() => {
                              setMessageText((prev) => prev + emoji);
                              setShowEmojiPicker(false);
                            }}
                          >
                            {emoji}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </Col>
            <Col xs="auto">
              <Button
                type="submit"
                variant="primary"
                className="send-button rounded-pill px-3"
                disabled={submitting || !messageText.trim()}
                aria-label="Send message"
              >
                {submitting ? <Spinner animation="border" size="sm" /> : <i className="bi bi-send-fill" aria-hidden="true"></i>}
              </Button>
            </Col>
          </Row>
          <Row className="mt-2">
            <Col>
              <Form.Control
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                onChange={(e) => setFile(e.target.files[0])}
                className="bg-light border-0 text-dark"
                disabled={submitting}
                aria-label="Select a file to upload"
              />
            </Col>
            <Col xs="auto">
              <Button
                variant="primary"
                onClick={handleFileUpload}
                disabled={submitting || !file}
                className="upload-button rounded-pill px-3"
                aria-label="Upload selected file"
              >
                Upload
              </Button>
            </Col>
          </Row>
        </Form>
      </footer>

      <Modal show={deleteModal.isOpen} onHide={closeDeleteModal} centered>
        <Modal.Header closeButton className="bg-light">
          <Modal.Title>Delete Message</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Are you sure you want to delete this message? This action cannot be undone.
        </Modal.Body>
        <Modal.Footer className="bg-light">
          <Button variant="secondary" onClick={closeDeleteModal} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDeleteMessage} disabled={submitting} aria-label="Confirm delete message">
            {submitting ? <Spinner animation="border" size="sm" /> : 'Delete'}
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal show={editModal.isOpen} onHide={closeEditModal} centered>
        <Modal.Header closeButton className="bg-light">
          <Modal.Title>Edit Message</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Form.Group>
            <Form.Label>Message Content</Form.Label>
            <Form.Control
              as="textarea"
              rows={3}
              value={editModal.content}
              onChange={(e) => setEditModal({ ...editModal, content: e.target.value })}
              placeholder="Edit your message..."
              maxLength={500}
              aria-label="Edit message content"
            />
          </Form.Group>
        </Modal.Body>
        <Modal.Footer className="bg-light">
          <Button variant="secondary" onClick={closeEditModal} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleEditMessage}
            disabled={submitting || !editModal.content.trim()}
            aria-label="Save edited message"
          >
            {submitting ? <Spinner animation="border" size="sm" /> : 'Save'}
          </Button>
        </Modal.Footer>
      </Modal>

      <div className="position-fixed bottom-0 end-0 p-3" style={{ zIndex: 11 }}>
        <Toast show={!!error} onClose={() => setError(null)} bg="danger" autohide delay={5000}>
          <Toast.Header closeButton className="text-danger">
            <strong className="me-auto">Error</strong>
          </Toast.Header>
          <Toast.Body className="text-white">{error}</Toast.Body>
        </Toast>
        <Toast show={!!success} onClose={() => setSuccess(null)} bg="success" autohide delay={3000}>
          <Toast.Header closeButton className="text-success">
            <strong className="me-auto">Success</strong>
          </Toast.Header>
          <Toast.Body className="text-white">{success}</Toast.Body>
        </Toast>
      </div>
    </div>
  );
};

export default GroupMessagesPage;