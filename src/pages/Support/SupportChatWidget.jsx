import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { initiateSupportRequest, getMessages, getSupportRequests, requestHumanAgent, closeConversation, uploadSupportFile, getSocketUrl, connectWebSocket } from '../../Services/widget';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import 'bootstrap/dist/css/bootstrap.min.css';
import './SupportChatWidget.css';
import { BiPaperclip, BiSend, BiUserPlus, BiXCircle } from 'react-icons/bi';

const SupportChatWidget = ({ ticketNumber: initialTicketNumber, isAgent, agentEmail }) => {
  const [tickets, setTickets] = useState([]);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [ticketNumber, setTicketNumber] = useState(initialTicketNumber);
  const [websocketUrl, setWebsocketUrl] = useState(null);
  const [token, setToken] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isHumanHandoff, setIsHumanHandoff] = useState(false);
  const socketRef = useRef(null);
  const chatBodyRef = useRef(null);
  const fileInputRef = useRef(null);
  const navigate = useNavigate();
  const fetchTicketsRef = useRef(null);
  const [nameFilter, setNameFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [filteredTickets, setFilteredTickets] = useState([]);

  // console.log('[SupportChatWidget] My Ticket is:', tickets);

  useEffect(() => {
    
    if (isAgent && (!agentEmail || typeof agentEmail !== 'string' || agentEmail.trim() === '')) {
      console.error('[SupportChatWidget] Invalid agent email:', agentEmail);
      toast.error('Invalid agent email. Please verify your credentials.');
      return;
    }
  }, [agentEmail, isAgent]);

  useEffect(() => {
    if (isAgent) {
      setLoadingTickets(false);
      return;
    }
    const fetchTickets = async () => {
      try {
        const email = agentEmail || localStorage.getItem('agent_email') || 'sodhi@gmail.com';
        console.log('[SupportChatWidget] Fetching tickets for email:', email, 'site_id: 10');
        const data = await getSupportRequests({ agent_email: email });
        // console.log('[SupportChatWidget] Raw ticket data:', JSON.stringify(data, null, 2));

        // Deduplicate incoming tickets by ticket_number
        const newTicketsMap = new Map();
        data.forEach((ticket) => {
          if (!newTicketsMap.has(ticket.ticket_number)) {
            newTicketsMap.set(ticket.ticket_number, ticket);
          } else {
            console.warn('[SupportChatWidget] Duplicate ticket detected:', {
              ticket_number: ticket.ticket_number,
              id: ticket.id,
              name: ticket.name,
              mobile: ticket.mobile,
              issue_description: ticket.issue_description,
              created_at: ticket.created_at,
            });
          }
        });

        // Merge with existing tickets, preserving all previous tickets
        setTickets((prevTickets) => {
          const prevTicketsMap = new Map(prevTickets.map((t) => [t.ticket_number, t]));
          // Update or add new tickets
          newTicketsMap.forEach((newTicket, ticketNumber) => {
            prevTicketsMap.set(ticketNumber, newTicket); // Overwrite if exists, else add
          });

          const updatedTickets = Array.from(prevTicketsMap.values()).sort(
            (a, b) => new Date(b.created_at) - new Date(a.created_at)
          );
          // console.log(
          //   '[SupportChatWidget] Tickets updated, total count:',
          //   updatedTickets.length,
          //   updatedTickets.map((t) => ({
          //     ticket_number: t.ticket_number,
          //     created_at: t.created_at,
          //   }))
          // );

          setLoadingTickets(false);
          return updatedTickets;
        });

        // Ticket selection only on initial load
        if (!selectedTicket && initialTicketNumber && newTicketsMap.has(initialTicketNumber)) {
          const ticket = newTicketsMap.get(initialTicketNumber);
          console.log('[SupportChatWidget] Initial ticket selected:', ticket.ticket_number);
          setSelectedTicket(ticket);
          setTicketNumber(ticket.ticket_number);
        }
      } catch (err) {
        console.error('[SupportChatWidget] Fetch tickets error:', err.message);
        toast.error(err.message || 'Failed to load tickets.');
        setLoadingTickets(false);
      }
    };

    fetchTicketsRef.current = fetchTickets;
    fetchTickets();
    const interval = setInterval(fetchTickets, 3000);
    return () => clearInterval(interval);
  }, [initialTicketNumber, isAgent, agentEmail]);

  useEffect(() => {
    if (!selectedTicket && !isAgent && !initialTicketNumber) return;

 const fetchWebsocketUrl = async () => {
      try {
        const authData = JSON.parse(localStorage.getItem('auth') || '{}');
        const userEmail = authData.sub || agentEmail || localStorage.getItem('agent_email') || 'sundeepsingh.ca@gmail.com';
        console.log('[SupportChatWidget] Selected email for agent_email:', userEmail);

        if (isAgent) {
          const response = await getSocketUrl(initialTicketNumber || selectedTicket?.ticket_number);
          console.log('[SupportChatWidget] Agent Socket Response:', response);
          setWebsocketUrl(response.websocket_url);
          setTicketNumber(initialTicketNumber || selectedTicket?.ticket_number);
          setToken(response.token || localStorage.getItem('accessToken'));
        } else {
          const ticketNumber = initialTicketNumber || selectedTicket?.ticket_number;
          if (ticketNumber && selectedTicket?.status !== 'closed') {
            // Use getSocketUrl for existing tickets
            console.log('[SupportChatWidget] Fetching WebSocket URL for existing ticket:', ticketNumber);
            const response = await getSocketUrl(ticketNumber);
            console.log('[SupportChatWidget] User Socket Response:', response);
            setWebsocketUrl(response.websocket_url);
            setTicketNumber(ticketNumber);
            setToken(response.token || localStorage.getItem('accessToken'));
          } else {
            // Initiate new ticket only if no ticket is selected
            console.log('[SupportChatWidget] Initiating new ticket for email:', userEmail);
            const payload = {
              ticket_number: selectedTicket?.ticket_number || `temp-${Date.now()}`,
              site_id: selectedTicket?.site_id || 10,
              department_id: selectedTicket?.department_id || 10,
              user_info: {
                name: selectedTicket?.name || 'User',
                email: userEmail,
                mobile: selectedTicket?.mobile || '9878765432'
              },
              issue: {
                description: selectedTicket?.issue_description || 'No description provided',
                priority: selectedTicket?.priority || 'MEDIUM'
              },
              agent_email: userEmail
            };
            console.log('[SupportChatWidget] Sending initiateSupportRequest payload:', JSON.stringify(payload, null, 2));
            console.log('[SupportChatWidget] Request Headers:', {
              Authorization: `Bearer ${localStorage.getItem('accessToken') || 'Not set'}`,
              'X-API-Key': import.meta.env.VITE_API_KEY || '[REDACTED]',
              'X-User-Email': userEmail
            });
            const response = await initiateSupportRequest(payload);
            console.log('[SupportChatWidget] User Socket Response:', response);
            setWebsocketUrl(response.websocket_url);
            setTicketNumber(response.ticket_number);
            setToken(response.token);
            if (fetchTicketsRef.current) {
              console.log('[SupportChatWidget] Triggering ticket refresh after creation');
              setTimeout(() => fetchTicketsRef.current(), 1000);
            }
          }
        }
      } catch (err) {
        console.error('[SupportChatWidget] WebSocket URL error:', {
          message: err.message,
          response: err.response?.data,
          status: err.response?.status,
          headers: err.config?.headers,
          payload: err.config?.data ? JSON.stringify(JSON.parse(err.config.data), null, 2) : 'No payload'
        });
        if (err.message.includes('not active') || err.message.includes('not found')) {
          setWebsocketUrl(null);
          setToken(null);
          toast.info('This ticket is not active. You can view chat history.');
        } else if (err.message.includes('Forbidden')) {
          toast.error('Authentication failed. Please verify your credentials or contact support.');
        } else {
          toast.error(err.message || 'Failed to fetch WebSocket URL.');
        }
      }
    };

    if (selectedTicket?.status === 'closed' || (isAgent && tickets.find(t => t.ticket_number === (initialTicketNumber || selectedTicket?.ticket_number))?.status === 'closed')) {
      console.log('[SupportChatWidget] Ticket is closed:', initialTicketNumber || selectedTicket?.ticket_number);
      setWebsocketUrl(null);
      setToken(null);
      toast.info('This ticket is closed. You can view chat history.');
      return;
    }

    fetchWebsocketUrl();
  }, [selectedTicket, initialTicketNumber, isAgent, agentEmail, tickets]);

  useEffect(() => {
    if (!websocketUrl || !token || !ticketNumber) {
      console.log('[SupportChatWidget] WebSocket setup skipped:', { websocketUrl, token, ticketNumber });
      return;
    }

    let retryCount = 0;
    const maxRetries = 3;

    const connect = () => {
      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        console.log('[SupportChatWidget] WebSocket already connected');
        return;
      }
      console.log('[SupportChatWidget] Connecting WebSocket:', websocketUrl);
      socketRef.current = connectWebSocket(
        ticketNumber,
        token,
        (message) => {
          console.log('[SupportChatWidget] WebSocket message:', message);
          setMessages((prev) => {
            if (prev.some((m) => m.timestamp === message.timestamp)) return prev;
            const newMessages = [...prev, message];
            return newMessages.slice(-100).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
          });
          if (message.message_type === 'notification') {
            toast.info(message.message);
          }
        },
        () => {
          console.log('[SupportChatWidget] WebSocket connected successfully');
          toast.success('Chat connected!');
          retryCount = 0;
        },
        (event) => {
          console.log('[SupportChatWidget] WebSocket disconnected: Code=', event.code, 'Reason=', event.reason || 'Unknown');
          toast.info(`Chat disconnected. Reconnecting...`);
          if (retryCount < maxRetries) {
            console.log(`[SupportChatWidget] Retrying connection (${retryCount + 1}/${maxRetries})...`);
            setTimeout(connect, 3000 * (retryCount + 1));
            retryCount++;
          } else {
            toast.error('Failed to reconnect chat. Please refresh the page.');
          }
        },
        (error) => {
          console.error('[SupportChatWidget] WebSocket error:', JSON.stringify(error, null, 2));
          toast.info('This ticket is not active. You can view chat history.');
        }
      );
    };

    connect();
    return () => {
      if (socketRef.current) {
        console.log('[SupportChatWidget] Closing WebSocket');
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, [websocketUrl, token, ticketNumber]);

  useEffect(() => {
    if (!ticketNumber) return;

    const fetchMessages = async () => {
      setLoadingMessages(true);
      try {
        console.log('[SupportChatWidget] Fetching messages for ticket:', ticketNumber);
        const data = await getMessages({ ticket_number: ticketNumber });
        console.log('[SupportChatWidget] Messages fetched:', data);
        setMessages(data.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)));
      } catch (err) {
        console.error('[SupportChatWidget] Fetch messages error:', err.message);
        toast.error(err.message || 'Failed to fetch messages.');
      } finally {
        setLoadingMessages(false);
      }
    };

    fetchMessages();
    const interval = setInterval(fetchMessages, 30000);
    return () => clearInterval(interval);
  }, [ticketNumber]);

  useEffect(() => {
    if (chatBodyRef.current) {
      chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const filterTickets = () => {
      let result = tickets;

      if (nameFilter.trim()) {
        result = result.filter((ticket) =>
          ticket.name?.toLowerCase().includes(nameFilter.toLowerCase()) ||
          ticket.email?.toLowerCase().includes(nameFilter.toLowerCase()) ||
          ticket.site_id?.toString().toLowerCase().includes(nameFilter.toLowerCase())
        );
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const oneWeekAgo = new Date(today);
      oneWeekAgo.setDate(today.getDate() - 7);

      if (dateFilter !== 'all') {
        result = result.filter((ticket) => {
          const createdAt = new Date(ticket.created_at);
          if (dateFilter === 'today') {
            return createdAt >= today;
          } else if (dateFilter === 'yesterday') {
            return createdAt >= yesterday && createdAt < today;
          } else if (dateFilter === 'week') {
            return createdAt >= oneWeekAgo;
          }
          return true;
        });
      }

      setFilteredTickets(result);
    };

    filterTickets();
  }, [tickets, nameFilter, dateFilter]);

  const handleSendMessage = () => {
    if (!messageText.trim()) {
      toast.error('Bhai, kuch toh likh!');
      return;
    }
    if (selectedTicket?.status === 'closed') {
      toast.error('Ticket band hai. Message nahi bhej sakta.');
      return;
    }
    if (isAgent && !isHumanHandoff) {
      toast.error('Please click Request Human before sending messages.');
      return;
    }
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      console.log('[SupportChatWidget] WebSocket band hai. Reconnect try kar raha...');
      toast.info('Connection lost. Reconnecting...');
      const connect = () => {
        if (!websocketUrl || !token || !ticketNumber) {
          console.error('[SupportChatWidget] Cannot reconnect: Missing WebSocket params:', { websocketUrl, token, ticketNumber });
          toast.error('Unable to send message. Please refresh the page.');
          return;
        }
        socketRef.current = connectWebSocket(
          ticketNumber,
          token,
          (message) => {
            setMessages((prev) => {
              if (prev.some((m) => m.timestamp === message.timestamp)) return prev;
              const newMessages = [...prev, message];
              return newMessages.slice(-100).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
            });
            if (message.message_type === 'notification') {
              toast.info(message.message);
            }
          },
          () => {
            console.log('[SupportChatWidget] WebSocket phir se connect hua');
            toast.success('Chat connect ho gaya! Message bhej raha...');
            console.log('[SupportChatWidget] Sending message, isAgent:', isAgent, 'isHumanHandoff:', isHumanHandoff);
            const message = {
              message_type: 'text',
              content: messageText,
              sender_type: isAgent || isHumanHandoff ? 'agent' : 'user',
              sender_email: agentEmail || localStorage.getItem('agent_email') || 'sodhi@gmail.com',
              timestamp: new Date().toISOString(),
            };
            socketRef.current.send(JSON.stringify(message));
            setMessages((prev) => [...prev, message].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)));
            setMessageText('');
          },
          (event) => {
            console.log('[SupportChatWidget] WebSocket band hua: Code=', event.code, 'Reason=', event.reason);
            toast.info('This ticket is not active. You can view chat history.');
          },
          (error) => {
            console.error('[SupportChatWidget] WebSocket error:', JSON.stringify(error, null, 2));
            toast.error('Failed to reconnect. Please refresh the page.');
          }
        );
      };
      connect();
      return;
    }
      console.log('[SupportChatWidget] Sending message, isAgent:', isAgent, 'isHumanHandoff:', isHumanHandoff);
    const message = {
      message_type: 'text',
      content: messageText,
      sender_type: isAgent || isHumanHandoff ? 'agent' : 'user',
      sender_email: agentEmail || localStorage.getItem('agent_email') || 'sodhi@gmail.com',
      timestamp: new Date().toISOString(),
    };
     console.log('[SupportChatWidget] Sending message:', JSON.stringify(message, null, 2));
    socketRef.current.send(JSON.stringify(message));
    setMessages((prev) => [...prev, message].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)));
    setMessageText('');
  };

 const handleFileUpload = async () => {
    console.log('[SupportChatWidget] handleFileUpload called:', { file: file ? file.name : 'None', ticketNumber, isAgent, isHumanHandoff });
    if (!file) {
      toast.error('Please select a file.');
      return;
    }
    if (selectedTicket?.status === 'closed') {
      toast.error('Ticket band hai. File upload nahi kar sakta.');
      return;
    }
    if (!ticketNumber) {
      toast.error('Invalid ticket number. Please select a ticket.');
      return;
    }
    if (isAgent && !isHumanHandoff) {
      toast.error('Please click Request Human before uploading files.');
      return;
    }
    if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      console.log('[SupportChatWidget] WebSocket band hai. Reconnect try kar raha...');
      toast.info('Connection lost. Reconnecting...');
      const connect = () => {
        if (!websocketUrl || !token || !ticketNumber) {
          console.error('[SupportChatWidget] Cannot reconnect: Missing WebSocket params:', { websocketUrl, token, ticketNumber });
          toast.error('Unable to upload file. Please refresh the page.');
          return;
        }
        socketRef.current = connectWebSocket(
          ticketNumber,
          token,
          (message) => {
            setMessages((prev) => {
              if (prev.some((m) => m.timestamp === message.timestamp)) return prev;
              const newMessages = [...prev, message];
              return newMessages.slice(-100).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
            });
            if (message.message_type === 'notification') {
              toast.info(message.message);
            }
          },
          () => {
            console.log('[SupportChatWidget] WebSocket phir se connect hua');
            toast.success('Chat connect ho gaya! File upload kar raha...');
            const upload = async () => {
              try {
                const response = await uploadSupportFile(file, ticketNumber);
                const downloadUrl = `https://supportdesk.fskindia.com/support/serve-file/${response.filename}`;
                console.log('[SupportChatWidget] File upload prepared:', { filename: response.filename, downloadUrl });
                const message = {
                  message_type: 'file_upload',
                  filename: response.filename,
                  content: response.content, // Base64 content for WebSocket
                  sender_type: isAgent || isHumanHandoff ? 'agent' : 'user',
                  sender_email: agentEmail || localStorage.getItem('agent_email') || 'sodhi@gmail.com',
                  timestamp: new Date().toISOString(),
                };
                socketRef.current.send(JSON.stringify(message));
                setMessages((prev) => {
                  const newMessages = [...prev, {
                    ...message,
                    content: downloadUrl, // Display as downloadable link
                  }].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
                  return newMessages.slice(-100);
                });
                setFile(null);
                fileInputRef.current.value = '';
                toast.success('File uploaded!');
              } catch (err) {
                console.error('[SupportChatWidget] File upload error:', err.message);
                toast.error(err.message || 'File upload nahi kar sakta. Please try again.');
              } finally {
                setSubmitting(false);
              }
            };
            upload();
          },
          (event) => {
            console.log('[SupportChatWidget] WebSocket band hua: Code=', event.code, 'Reason=', event.reason);
            toast.info('This ticket is not active. You can view chat history.');
          },
          (error) => {
            console.error('[SupportChatWidget] WebSocket error:', JSON.stringify(error, null, 2));
            toast.error('Failed to reconnect. Please refresh the page.');
          }
        );
      };
      connect();
      return;
    }
    setSubmitting(true);
    try {
      const response = await uploadSupportFile(file, ticketNumber);
      const downloadUrl = `https://supportdesk.fskindia.com/support/serve-file/${response.filename}`;
      console.log('[SupportChatWidget] File upload prepared:', { filename: response.filename, downloadUrl });
      const message = {
        message_type: 'file_upload',
        filename: response.filename,
        content: response.content, // Base64 content for WebSocket
        sender_type: isAgent || isHumanHandoff ? 'agent' : 'user',
        sender_email: agentEmail || localStorage.getItem('agent_email') || 'sodhi@gmail.com',
        timestamp: new Date().toISOString(),
      };
      socketRef.current.send(JSON.stringify(message));
      setMessages((prev) => {
        const newMessages = [...prev, {
          ...message,
          content: downloadUrl, // Display as downloadable link
        }].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        return newMessages.slice(-100);
      });
      setFile(null);
      fileInputRef.current.value = '';
      toast.success('File uploaded!');
    } catch (err) {
      console.error('[SupportChatWidget] File upload error:', err.message);
      toast.error(err.message || 'File upload nahi kar sakta. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestHuman = async () => {
    if (!ticketNumber) {
      toast.error('No ticket selected.');
      return;
    }
    if (selectedTicket?.status === 'closed') {
      toast.error('Ticket band hai. Human agent request nahi kar sakta.');
      return;
    }
    if (!agentEmail && isAgent) {
      toast.error('Agent email missing. Please login again.');
      return;
    }
    setSubmitting(true);
    try {
      await requestHumanAgent({
        ticket_number: ticketNumber,
        agent_email: agentEmail || localStorage.getItem('agent_email') || 'sodhi@gmail.com',
      });
      setIsHumanHandoff(true);
      toast.success('Agent notified!');
    } catch (err) {
      console.error('[SupportChatWidget] Request human error:', err.message);
      toast.error(err.message || 'Human agent request nahi kar sakta. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseConversation = async () => {
    if (!ticketNumber || !feedback.trim()) {
      toast.error('Please provide feedback.');
      return;
    }
    setSubmitting(true);
    try {
      await closeConversation({ ticket_number: ticketNumber, feedback });
      toast.success('Ticket closed!');
      setMessages([]);
      setFeedback('');
      setSelectedTicket(null);
      setTicketNumber(null);
      setWebsocketUrl(null);
      setToken(null);
      setIsHumanHandoff(false);

      setTickets((prev) => prev.filter((t) => t.ticket_number !== ticketNumber));
    } catch (err) {
      console.error('[SupportChatWidget] Close conversation error:', err.message);
      toast.error(err.message || 'Failed to close ticket.');
    } finally {
      setSubmitting(false);
    }
  };

 const getSenderLabel = (msg) => {
  const senderType = (typeof msg.sender_type === 'string' && msg.sender_type)
    ? msg.sender_type.charAt(0).toUpperCase() + msg.sender_type.slice(1)
    : 'Unknown';
  const senderEmail = msg.sender_email ? ` (${msg.sender_email})` : '';
  return `${senderType}${senderEmail}`;
};

  return (
    <div className="support-chat-wrapper">
      <div className={`support-chat-container ${isAgent ? 'no-sidebar' : ''}`}>
        {!isAgent && (
          <div className="sidebar">
            <h4 className="sidebar-title">Your Tickets</h4>
            <div className="filter-panel mb-3">
              <input
                type="text"
                className="form-control mb-2"
                placeholder="Search by name, email, or site..."
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                aria-label="Search tickets by name, email, or site"
              />
              <div className="btn-group d-flex">
                <button
                  className={`btn btn-sm ${dateFilter === 'all' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setDateFilter('all')}
                  aria-label="Show all tickets"
                >
                  All
                </button>
                <button
                  className={`btn btn-sm ${dateFilter === 'today' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setDateFilter('today')}
                  aria-label="Show today's tickets"
                >
                  Today
                </button>
                <button
                  className={`btn btn-sm ${dateFilter === 'yesterday' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setDateFilter('yesterday')}
                  aria-label="Show yesterday's tickets"
                >
                  Yesterday
                </button>
                <button
                  className={`btn btn-sm ${dateFilter === 'week' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setDateFilter('week')}
                  aria-label="Show last week's tickets"
                >
                  Last Week
                </button>
              </div>
            </div>
            {loadingTickets ? (
              <div className="text-center py-4">
                <div className="spinner-border text-primary" role="status">
                  <span className="visually-hidden">Loading...</span>
                </div>
              </div>
            ) : filteredTickets.length === 0 ? (
              <p className="text-muted text-center py-4">No tickets match the filters.</p>
            ) : (
              <div className="ticket-list">
                {filteredTickets.map((ticket) => (
                  <div
                    key={ticket.ticket_number}
                    className={`ticket-card ${selectedTicket?.ticket_number === ticket.ticket_number ? 'active' : ''}`}
                    onClick={() => {
                      console.log('[SupportChatWidget] Ticket clicked:', ticket.ticket_number);
                      setSelectedTicket(ticket);
                      setTicketNumber(ticket.ticket_number);
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        console.log('[SupportChatWidget] Ticket selected via Enter:', ticket.ticket_number);
                        setSelectedTicket(ticket);
                        setTicketNumber(ticket.ticket_number);
                      }
                    }}
                    aria-label={`Select ticket ${ticket.ticket_number}`}
                  >
                    <div className="ticket-header">
                      <strong>{ticket.name || 'N/A'}</strong>
                      <span className={`badge ${ticket.status === 'initiated' ? 'bg-success' : 'bg-secondary'}`}>
                        {ticket.status.charAt(0).toUpperCase() + ticket.status.slice(1) || 'Open'}
                      </span>
                    </div>
                    <p className="ticket-issue">{ticket.issue_description || 'No description available'}</p>
                    <small className="text-muted">
                      Created: {new Date(ticket.created_at || Date.now()).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </small>
                    <small className="text-muted d-block">
                      Agent: {ticket.agent_email || 'Unassigned'}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="chat-panel">
          {!selectedTicket && !isAgent ? (
            <div className="card new-ticket-card">
              <div className="card-body text-center py-5">
                <h5 className="text-muted">Select a ticket to start chatting</h5>
              </div>
            </div>
          ) : (
            <div className="card chat-card">
              <div className="card-header">
                <b>Name: {selectedTicket?.name || 'N/A'}, Email: {selectedTicket?.email || 'N/A'}</b>
                <span className={`badge ${selectedTicket?.status === 'initiated' ? 'bg-success' : 'bg-secondary'}`}>
                  {selectedTicket?.status.charAt(0).toUpperCase() + selectedTicket?.status.slice(1) || 'Open'}
                </span>
              </div>
              <div className="card-body chat-body" ref={chatBodyRef}>
                {loadingMessages ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" role="status">
                      <span className="visually-hidden">Loading...</span>
                    </div>
                  </div>
                ) : messages.length === 0 ? (
                  <p className="text-muted text-center py-4">No messages yet. Start the conversation!</p>
                ) : (
                  <div className="chat-messages">
                    {messages.map((msg, index) => (
                      <div
                        key={index}
                        className={`message ${msg.sender_type === 'agent' || msg.sender_type === 'bot' ? 'message-right' : 'message-left'}`}
                      >
                        <div className="message-sender">{getSenderLabel(msg)}</div>
                        <div className="message-content">
                          {msg.message_type === 'text' && <p>{msg.content}</p>}
                          {msg.message_type === 'file_upload' && (
                            <a href={msg.content} target="_blank" rel="noopener noreferrer" className="file-link">
                              <BiPaperclip /> {msg.filename}
                            </a>
                          )}
                          {msg.message_type === 'file' && (
                            <a href={msg.attachment_url} target="_blank" rel="noopener noreferrer" className="file-link">
                              <BiPaperclip /> {msg.content}
                            </a>
                          )}
                          {msg.message_type === 'notification' && (
                            <p className="text-info">{msg.message}</p>
                          )}
                          <small className="text-muted d-block mt-1">
                            {new Date(msg.timestamp).toLocaleString('en-US', {
                              hour: 'numeric',
                              minute: 'numeric',
                              hour12: true,
                            })}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="card-footer">

                <div className="input-group mb-3">
                  <input
                    type="text"
                    className="form-control chat-input"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Type your message..."
                    disabled={submitting || selectedTicket?.status === 'closed'}
                    aria-label="Message input"
                    onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  />
                  
                  <input
                    type="file"
                    className="form-control"
                    ref={fileInputRef}
                    onChange={(e) => {
                      const selectedFile = e.target.files[0];
                      setFile(selectedFile);
                      console.log('[SupportChatWidget] File selected:', selectedFile ? selectedFile.name : 'None');
                    }}
                    disabled={submitting || selectedTicket?.status === 'closed' || (isAgent && !isHumanHandoff)}
                    accept="image/jpeg,image/png,application/pdf"
                    style={{ maxWidth: '120px' }}
                    aria-label="File upload"
                  />
                  <button
                    className="btn btn-primary"
                    onClick={handleSendMessage}
                    disabled={submitting || !messageText.trim() || selectedTicket?.status === 'closed'}
                    aria-label="Send message"
                  >
                    <BiSend />
                  </button>
                 <button
                    className="btn btn-secondary"
                    onClick={handleFileUpload}
                    disabled={submitting || !file || selectedTicket?.status === 'closed' || (isAgent && !isHumanHandoff)}
                    aria-label="Upload file"
                  >
                    <BiPaperclip />
                  </button>
                </div>
                <div className="action-buttons">
                  <button
                    className="btn btn-warning"
                    onClick={handleRequestHuman}
                    disabled={submitting || selectedTicket?.status === 'closed'}
                    aria-label="Request human agent"
                  >
                    <BiUserPlus /> Request Human
                  </button>
                  <button
                    className="btn btn-danger"
                    onClick={() => setFeedback(feedback ? '' : 'Please provide feedback')}
                    disabled={submitting || selectedTicket?.status === 'closed'}
                    aria-label="Close ticket"
                  >
                    <BiXCircle /> Close Ticket
                  </button>
                </div>
                {feedback && (
                  <div className="details">
                    <textarea
                      className="form-control"
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Please provide feedback before closing the ticket..."
                      rows="4"
                      disabled={submitting}
                      aria-label="Feedback input"
                    />
                    <button
                      className="btn btn-danger mt-2 w-100"
                      onClick={handleCloseConversation}
                      disabled={submitting || !feedback.trim()}
                      aria-label="Confirm close ticket"
                    >
                      Confirm Close
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
        theme="light"
        toastStyle={{
          background: '#ffffff',
          color: '#1f2937',
          borderRadius: '12px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.1)',
        }}
      /> */}
    </div>
  );
};
export default SupportChatWidget;