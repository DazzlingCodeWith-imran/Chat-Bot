import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import logo from '../images/Easy return logo png.png';
import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap-icons/font/bootstrap-icons.css";
import { useNavigate } from 'react-router-dom';
import { getDirectMessages, getRecentChats, getUnreadCount, markAllRead } from '../Services/DirectsmsApi';

const BASE_URL = "https://chatsupport.fskindia.com";
const WS_BASE = "wss://chatsupport.fskindia.com"; 
const TOKEN = localStorage.getItem("accessToken");
const ME_ID = parseInt(localStorage.getItem("userId"));

export default function ChatApp() {
  const [users, setUsers] = useState([]);
  const [filteredUsers, setFilteredUsers] = useState([]);
  const [activeUser, setActiveUser] = useState(null);
  const [ws, setWs] = useState(null);
  const [messages, setMessages] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("messages");
  const [recentChats, setRecentChats] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [selectedMessages, setSelectedMessages] = useState([]);
  const messagesEndRef = useRef();
  const navigate = useNavigate();

  // Fetch users, recent chats, and unread counts
  useEffect(() => {
    if (!ME_ID || !TOKEN) {
      navigate("/auth-login");
      return;
    }

    // Fetch users
    axios.get(`${BASE_URL}/users/?skip=0&limit=100`, {
      headers: { Authorization: `Bearer ${TOKEN}` }
    })
      .then(res => {
        const filtered = res.data.records.filter(u => u.id !== ME_ID);
        setUsers(filtered);
        setFilteredUsers(filtered);
      })
      .catch(err => {
        console.error('Error fetching users:', err);
        if (err.response?.status === 401) {
          localStorage.removeItem("accessToken");
          localStorage.removeItem("userId");
          navigate("/auth-login");
        }
      });

    // Fetch recent chats
    getRecentChats()
      .then(chats => {
        setRecentChats(chats);
        const counts = {};
        chats.forEach(chat => {
          counts[chat.recipient_id] = chat.unread_count || 0;
        });
        setUnreadCounts(counts);
      })
      .catch(err => console.error('Error fetching recent chats:', err));

    // Fetch unread counts
    getUnreadCount(ME_ID)
      .then(data => {
        const counts = {};
        Object.keys(data).forEach(userId => {
          counts[parseInt(userId)] = data[userId] || 0;
        });
        setUnreadCounts(prev => ({ ...prev, ...counts }));
      })
      .catch(err => console.error('Error fetching unread count:', err.message));
  }, []);

  // Filter users based on search term
  useEffect(() => {
    if (searchTerm.trim() === "") {
      setFilteredUsers(users);
    } else {
      const filtered = users.filter(user =>
        `${user.first_name} ${user.last_name}`.toLowerCase().includes(searchTerm.toLowerCase())
      );
      setFilteredUsers(filtered);
    }
  }, [searchTerm, users]);

  // WebSocket connection
  useEffect(() => {
    if (!activeUser || !ME_ID || !TOKEN) return;

    if (ws) ws.close();

    const socket = new WebSocket(`${WS_BASE}/messaging/ws/${ME_ID}/${TOKEN}`);
    setWs(socket);

    socket.onopen = () => {
      setConnectionStatus("connected");
      console.log("WebSocket connected");
    };

    socket.onerror = (error) => {
      setConnectionStatus("error");
      console.error("WebSocket error:", error);
    };

    socket.onclose = () => {
      setConnectionStatus("disconnected");
      console.log("WebSocket disconnected, reconnecting...");
      setTimeout(() => setWs(new WebSocket(`${WS_BASE}/messaging/ws/${ME_ID}/${TOKEN}`)), 3000);
    };

    socket.onmessage = (e) => {
      const message = JSON.parse(e.data);
      console.log("WebSocket message received:", message);

      if (message.type === "message") {
        setMessages(prev => {
          const messageExists = prev.some(msg => msg.id === message.id);
          if (messageExists) return prev;
          const updatedMessages = [...prev, message];
          if (message.sender_id === activeUser?.id) {
            // Mark as read if the message is from the active user
            markAllRead()
              .then(() => {
                setUnreadCounts(prev => ({ ...prev, [activeUser.id]: 0 }));
                updatedMessages.forEach(msg => {
                  if (msg.sender_id !== ME_ID && !msg.read) {
                    msg.read = true;
                  }
                });
                if (socket.readyState === 1) {
                  socket.send(JSON.stringify({
                    type: "status_update",
                    sender_id: ME_ID,
                    recipient_id: activeUser.id,
                    status: "read"
                  }));
                }
              })
              .catch(err => console.error('Error marking messages as read:', err));
          }
          return updatedMessages;
        });

        if (message.sender_id !== ME_ID && message.sender_id !== activeUser?.id) {
          // Update unread count for non-active users
          setUnreadCounts(prev => ({
            ...prev,
            [message.sender_id]: (prev[message.sender_id] || 0) + 1
          }));
          // Fetch recent chats to update last message
          getRecentChats()
            .then(chats => setRecentChats(chats))
            .catch(err => console.error('Error updating recent chats:', err));
        }
      } else if (message.type === "status_update") {
        setMessages(prev => {
          const updatedMessages = [...prev];
          updatedMessages.forEach(msg => {
            if (msg.id === message.message_id) {
              msg.read = message.status === "read";
            }
          });
          return updatedMessages;
        });
        if (message.sender_id === activeUser?.id) {
          setUnreadCounts(prev => ({ ...prev, [activeUser.id]: 0 }));
        }
      } else if (message.type === "delete_message") {
        setMessages(prev => prev.filter(msg => msg.id !== message.message_id));
        setSelectedMessages(prev => prev.filter(id => id !== message.message_id));
      }
    };

    // Fetch chat history
    getDirectMessages(ME_ID, activeUser.id, 0, 100)
      .then(messages => {
        setMessages(messages);
        markAllRead()
          .then(() => {
            setUnreadCounts(prev => ({ ...prev, [activeUser.id]: 0 }));
            if (socket.readyState === 1) {
              socket.send(JSON.stringify({
                type: "status_update",
                sender_id: ME_ID,
                recipient_id: activeUser.id,
                status: "read"
              }));
            }
          })
          .catch(err => console.error('Error marking messages as read:', err));
      })
      .catch(err => console.error('Error fetching messages:', err));

    return () => socket.close();
  }, [activeUser]);

  // Scroll to bottom of messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = (e) => {
    e.preventDefault();
    const input = e.target.elements.message;
    const text = input.value.trim();

    if (text && ws && ws.readyState === 1) {
      const message = {
        type: "message",
        sender_id: ME_ID,
        recipient_id: activeUser.id,
        content: text,
        timestamp: new Date().toISOString(),
        delivered: true,
        read: false
      };

      ws.send(JSON.stringify(message));
      setMessages(prev => {
        const messageExists = prev.some(msg => msg.id === message.id);
        if (messageExists) return prev;
        return [...prev, message];
      });
      input.value = "";

      // Sync with API
      setTimeout(() => {
        getDirectMessages(ME_ID, activeUser.id, 0, 100)
          .then(updatedMessages => {
            setMessages(updatedMessages);
            // Update recent chats
            getRecentChats()
              .then(chats => setRecentChats(chats))
              .catch(err => console.error('Error updating recent chats:', err));
          })
          .catch(err => console.error('Error syncing messages:', err));
      }, 500);
    }
  };

  const deleteSelectedMessages = () => {
    if (window.confirm(`Are you sure you want to delete ${selectedMessages.length} message(s)?`)) {
      if (ws && ws.readyState === WebSocket.OPEN && selectedMessages.length > 0) {
        selectedMessages.forEach(messageId => {
          const deleteMessage = {
            type: "delete_message",
            message_id: messageId
          };
          ws.send(JSON.stringify(deleteMessage));
        });

        setMessages(prev => prev.filter(msg => !selectedMessages.includes(msg.id)));
        setSelectedMessages([]);

        setTimeout(() => {
          getDirectMessages(ME_ID, activeUser.id, 0, 100)
            .then(updatedMessages => {
              setMessages(updatedMessages);
            })
            .catch(err => console.error('Error syncing messages after deletion:', err));
        }, 500);
      }
    }
  };

  const handleMessageSelect = (messageId) => {
    setSelectedMessages(prev =>
      prev.includes(messageId)
        ? prev.filter(id => id !== messageId)
        : [...prev, messageId]
    );
  };

  const handleSelectAll = () => {
    setSelectedMessages(prev =>
      prev.length === messages.length
        ? []
        : messages.map(msg => msg.id)
    );
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return "";
    const date = new Date(timestamp);
    const now = new Date();
    const diffInMinutes = Math.floor((now - date) / 1000 / 60);
    
    if (diffInMinutes < 1) return "Just now";
    if (diffInMinutes < 60) return `${diffInMinutes} min ago`;
    if (diffInMinutes < 1440) return `${Math.floor(diffInMinutes / 60)} hr ago`;
    return date.toLocaleDateString() + " " + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).toUpperCase();
  };

  const getLastMessage = (userId) => {
    const chat = recentChats.find(c => c.recipient_id === userId);
    if (chat) {
      return { content: chat.last_message, timestamp: chat.last_message_timestamp };
    }
    // Fallback: Fetch messages if recentChats is empty
    getDirectMessages(ME_ID, userId, 0, 1)
      .then(messages => {
        if (messages.length > 0) {
          const lastMessage = messages[messages.length - 1];
          setRecentChats(prev => [
            ...prev,
            {
              recipient_id: userId,
              last_message: lastMessage.content,
              last_message_timestamp: lastMessage.timestamp,
              unread_count: lastMessage.read ? 0 : 1
            }
          ]);
          return { content: lastMessage.content, timestamp: lastMessage.timestamp };
        }
        return {};
      })
      .catch(err => console.error('Error fetching last message:', err));
    return {};
  };

  const getInitials = (firstName, lastName) => {
    return `${firstName.charAt(0)}${lastName ? lastName.charAt(0) : ''}`.toUpperCase();
  };

  return (
    <div className="d-flex" style={{ height: "100vh", marginTop: "60px", padding: "10px", fontFamily: "'Inter', sans-serif" }}>
      {/* Sidebar */}
      <div className="d-flex flex-column bg-white shadow-sm rounded-3" style={{ width: "300px", border: "1px solid #e9ecef" }}>
        <div className="p-3 border-bottom d-flex align-items-center">
          <img src={logo} alt="MSM Logo" style={{ width: "60px" }} />
          <h2 className="ms-2 mb-0" style={{ fontSize: "1.5rem", color: "#1a1a1a" }}>Chats</h2>
        </div>

        <div className="d-flex border-bottom">
          <button
            className={`flex-grow-1 btn ${activeTab === "messages" ? "btn-primary" : "btn-outline-primary"} rounded-0`}
            onClick={() => setActiveTab("messages")}
          >
            Messages
          </button>
          <button
            className={`flex-grow-1 btn ${activeTab === "groups" ? "btn-primary" : "btn-outline-primary"} rounded-0`}
            onClick={() => navigate('/groups')}
          >
            Groups
          </button>
        </div>

        <div className="p-3 border-bottom">
          <div className="input-group rounded-3 overflow-hidden">
            <span className="input-group-text bg-light border-0">
              <i className="bi bi-search" style={{ color: "#6c757d" }}></i>
            </span>
            <input
              type="text"
              className="form-control border-0 bg-light"
              placeholder="Search users..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ fontSize: "14px" }}
            />
          </div>
        </div>

        <div className="flex-grow-1 overflow-auto">
          {filteredUsers.map(user => {
            const { content: lastMessage, timestamp: lastMessageTime } = getLastMessage(user.id) || {};
            return (
              <div
                key={user.id}
                className={`d-flex align-items-center p-3 border-bottom cursor-pointer ${activeUser?.id === user.id ? "bg-primary bg-opacity-10" : ""}`}
                onClick={() => setActiveUser(user)}
                style={{ transition: "background-color 0.2s" }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "#f1f3f5"}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = activeUser?.id === user.id ? "rgba(13, 110, 253, 0.1)" : "transparent"}
              >
                <div className="position-relative me-3">
                  {user.profile_picture ? (
                    <img
                      src={user.profile_picture}
                      alt="Profile"
                      className="rounded-circle"
                      style={{ width: "40px", height: "40px", objectFit: "cover" }}
                    />
                  ) : (
                    <div
                      className="rounded-circle bg-secondary d-flex align-items-center justify-content-center text-white"
                      style={{ width: "40px", height: "40px", fontSize: "16px" }}
                    >
                      {getInitials(user.first_name, user.last_name || '')}
                    </div>
                  )}
                  <div
                    className="position-absolute bottom-0 end-0 rounded-circle border border-white"
                    style={{
                      width: "10px",
                      height: "10px",
                      backgroundColor: user.availability ? "#28a745" : "#6c757d"
                    }}
                  ></div>
                </div>
                <div className="flex-grow-1">
                  <div className="d-flex justify-content-between align-items-center">
                    <strong className="text-dark" style={{ fontSize: "14px" }}>{user.first_name} {user.last_name}</strong>
                    <small className="text-primary" style={{ fontSize: "12px" }}>{formatTime(lastMessageTime)}</small>
                  </div>
                  <div className="d-flex justify-content-between align-items-center">
                    <small className="text-muted text-truncate" style={{ maxWidth: "150px", fontSize: "12px" }}>
                      {lastMessage ? (lastMessage.length > 20 ? lastMessage.substring(0, 20) + "..." : lastMessage) : "No messages yet"}
                    </small>
                    {unreadCounts[user.id] > 0 && (
                      <span className="badge bg-primary rounded-circle ms-2 d-flex align-items-center justify-content-center"
                        style={{ width: "20px", height: "20px", fontSize: "10px" }}>
                        {unreadCounts[user.id]}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-grow-1 d-flex flex-column ms-3 bg-white rounded-3 shadow-sm">
        <div className="p-2 text-center" style={{ backgroundColor: connectionStatus === "connected" ? "#d4edda" : "#f8d7da" }}>
          <small>{connectionStatus === "connected" ? "Connected" : "Disconnected"}</small>
        </div>
        {activeUser ? (
          <>
            <div className="d-flex align-items-center p-3 border-bottom">
              <div className="position-relative me-3">
                {activeUser.profile_picture ? (
                  <img
                    src={activeUser.profile_picture}
                    alt="Profile"
                    className="rounded-circle"
                    style={{ width: "40px", height: "40px", objectFit: "cover" }}
                  />
                ) : (
                  <div
                    className="rounded-circle bg-primary d-flex align-items-center justify-content-center text-white"
                    style={{ width: "40px", height: "40px", fontSize: "16px" }}
                  >
                    {getInitials(activeUser.first_name, activeUser.last_name || '')}
                  </div>
                )}
                <div
                  className="position-absolute bottom-0 end-0 rounded-circle border border-white"
                  style={{
                    width: "10px",
                    height: "10px",
                    backgroundColor: activeUser.availability ? "#28a745" : "#6c757d"
                  }}
                ></div>
              </div>
              <div>
                <h5 className="m-0" style={{ fontSize: "16px" }}>
                  {activeUser.first_name} {activeUser.last_name}
                  {activeUser.availability && (
                    <small className="ms-2 text-success">Online</small>
                  )}
                </h5>
                <small className="text-muted" style={{ fontSize: "12px" }}>
                  Active {formatTime(activeUser.last_login)}
                </small>
              </div>
              <div className="ms-auto d-flex align-items-center">
                <input
                  type="checkbox"
                  className="me-2"
                  checked={selectedMessages.length === messages.length && messages.length > 0}
                  onChange={handleSelectAll}
                  title="Select All"
                />
                <span className="me-2" style={{ fontSize: "14px" }}>Select All</span>
                {selectedMessages.length > 0 && (
                  <button className="btn btn-danger btn-sm" onClick={deleteSelectedMessages}>
                    Delete ({selectedMessages.length})
                  </button>
                )}
              </div>
            </div>

            <div
              className="flex-grow-1 p-3 overflow-auto"
              style={{ backgroundColor: "#f8f9fa" }}
            >
              {messages.length === 0 ? (
                <div className="text-center text-muted">
                  No messages yet.
                </div>
              ) : (
                messages.map((message, index) => (
                  <div
                    key={index}
                    className={`d-flex mb-3 ${message.sender_id === ME_ID ? "justify-content-end" : "justify-content-start"}`}
                  >
                    <div
                      className={`p-3 rounded-3 shadow-sm ${message.sender_id === ME_ID ? "bg-primary text-white" : "bg-white"}`}
                      style={{ maxWidth: "70%", transition: "all 0.2s" }}
                    >
                      <div className="d-flex align-items-center">
                        <input
                          type="checkbox"
                          className="me-2"
                          checked={selectedMessages.includes(message.id)}
                          onChange={() => handleMessageSelect(message.id)}
                        />
                        <span>{message.content}</span>
                      </div>
                      <div
                        className={`d-flex justify-content-end align-items-center mt-1 ${message.sender_id === ME_ID ? "text-white-50" : "text-muted"}`}
                      >
                        <small style={{ fontSize: "10px" }}>{formatTime(message.timestamp)}</small>
                        {message.sender_id === ME_ID && (
                          <span className="ms-2">
                            {message.read ? (
                              <i className="bi bi-check2-all text-success" title="Read"></i>
                            ) : (
                              <i className="bi bi-check2 text-muted" title="Delivered"></i>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="p-3 border-top bg-white">
              <form onSubmit={sendMessage}>
                <div className="input-group">
                  <input
                    type="text"
                    name="message"
                    className="form-control border rounded-start"
                    placeholder="Type a message..."
                    autoComplete="off"
                    style={{ fontSize: "14px" }}
                  />
                  <button className="btn btn-primary rounded-end" type="submit">
                    <i className="bi bi-send"></i>
                  </button>
                </div>
              </form>
            </div>
          </>
        ) : (
          <div className="d-flex flex-column align-items-center justify-content-center h-100 bg-light rounded-3">
            <i className="bi bi-chat-square-text" style={{ fontSize: "5rem", color: "#dee2e6" }}></i>
            <h4 className="mt-3 text-muted">Select a chat to start messaging</h4>
          </div>
        )}
      </div>
    </div>
  );
}