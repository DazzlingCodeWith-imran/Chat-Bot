import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import SupportChatWidget from './SupportChatWidget';
import NotificationService from '../../Services/NotificationService';
import axios from 'axios';
import 'bootstrap/dist/css/bootstrap.min.css';
import './AgentDashboard.css';

const BASE_URL_USER = "https://chatsupport.fskindia.com";

const AgentDashboard = () => {
  const [tickets, setTickets] = useState([]);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [agentEmail, setAgentEmail] = useState(null);
  const navigate = useNavigate();

  // Fetch user email on mount
  useEffect(() => {
    const accessToken = localStorage.getItem('accessToken');
    if (!accessToken) {
      toast.error('Please login again.');
      navigate('/auth-login');
      return;
    }

    const fetchUserEmail = async () => {
      try {
        console.log("[AgentDashboard] Fetching user details");
        const response = await axios.get(`${BASE_URL_USER}/users/me`, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        });
        const email = response.data.user?.email;
        if (!email) {
          throw new Error("No email found in user data");
        }
        console.log("[AgentDashboard] User email fetched:", email);
        setAgentEmail(email);
        localStorage.setItem('userEmail', email);
      } catch (err) {
        console.error("[AgentDashboard] Error fetching user details:", {
          status: err.response?.status,
          message: err.message,
          details: err.response?.data?.detail || "No details"
        });
        toast.error('Failed to fetch user details. Please login again.');
        navigate('/auth-login');
      }
    };

    const savedEmail = localStorage.getItem('userEmail');
    if (savedEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(savedEmail)) {
      console.log("[AgentDashboard] Using saved email:", savedEmail);
      setAgentEmail(savedEmail);
    } else {
      fetchUserEmail();
    }
  }, [navigate]);

  // Fetch tickets and set up notifications
  useEffect(() => {
    if (!agentEmail) {
      console.log("[AgentDashboard] Waiting for agentEmail to initialize notifications");
      return;
    }

    const accessToken = localStorage.getItem('accessToken');
    if (!accessToken) {
      toast.error('No access token found. Please login again.');
      navigate('/auth-login');
      return;
    }

    const setupNotifications = async () => {
      setLoading(true);
      try {
        console.log(`[AgentDashboard] Initializing notifications for ${agentEmail}`);
        await NotificationService.initialize(agentEmail, accessToken, '8');

        // Subscribe to ticket notifications
        const ticketCallback = (notification) => {
          toast.info(notification.message || `New ticket: ${notification.ticket_number}`);
          console.log('[AgentDashboard] Received ticket notification:', notification);
          setTickets((prev) => {
            if (notification.status !== 'initiated') return prev;
            const exists = prev.find((t) => t.ticket_number === notification.ticket_number);
            if (exists) {
              return prev.map((t) =>
                t.ticket_number === notification.ticket_number ? { ...t, ...notification } : t
              );
            }
            return [...prev, notification];
          });
        };
        NotificationService.subscribe("ticket", ticketCallback);

        // Subscribe to errors
        const errorCallback = (error) => {
          console.log('[AgentDashboard] Error notification:', error);
          toast.error(error.message === "Ticket endpoint not found" ?
            "Unable to fetch tickets. Contact support." :
            error.message);
          if (error.message.includes("Session expired")) {
            navigate('/auth-login');
          }
        };
        NotificationService.subscribe("error", errorCallback);

        // Fetch initial tickets
        const data = await NotificationService.fetchTickets();
        const activeTickets = data.filter((t) => t.status === 'initiated');
        console.log('[AgentDashboard] Active tickets loaded:', activeTickets);
        setTickets(activeTickets);
      } catch (err) {
        console.error('[AgentDashboard] Initialization error:', err);
        toast.error('Failed to initialize notifications. Contact support.');
        setTickets([]);
      } finally {
        setLoading(false);
      }

      return () => {
        NotificationService.unsubscribe("ticket", ticketCallback);
        NotificationService.unsubscribe("error", errorCallback);
        NotificationService.close();
      };
    };

    setupNotifications();
  }, [agentEmail, navigate]);

  // Handle ticket selection
  const handleSelectTicket = (ticket) => {
    const accessToken = localStorage.getItem('accessToken');
    if (!accessToken) {
      toast.error('Session expired. Please login again.');
      navigate('/auth-login');
      return;
    }
    if (!ticket.ticket_number) {
      toast.error('Invalid ticket: Ticket number missing.');
      return;
    }
    setSelectedTicket(ticket);
  };

  return (
    <div className="agent-dashboard-container">
      <div className="dashboard-header">
        <h3 className="dashboard-title">Agent Dashboard</h3>
        <span className="agent-email">{agentEmail || 'Agent'}</span>
      </div>
      <div className="dashboard-content">
        <div className="ticket-sidebar">
          <h5 className="sidebar-title">Active Tickets</h5>
          {loading ? (
            <div className="text-center">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Loading...</span>
              </div>
            </div>
          ) : tickets.length === 0 ? (
            <div className="empty-state">
              <i className="bi bi-ticket-detailed empty-icon"></i>
              <p>No active tickets available.</p>
            </div>
          ) : (
            tickets.map((ticket) => (
              <div
                key={ticket.ticket_number}
                className={`ticket-card ${selectedTicket?.ticket_number === ticket.ticket_number ? 'active' : ''}`}
                onClick={() => handleSelectTicket(ticket)}
                onKeyDown={(e) => e.key === 'Enter' && handleSelectTicket(ticket)}
                tabIndex={0}
                role="button"
                aria-label={`Select ticket ${ticket.ticket_number}`}
              >
                <div className="ticket-header">
                  <strong>Ticket: {ticket.ticket_number.slice(0, 8)}</strong>
                  <span className={`badge bg-${ticket.priority?.toLowerCase() || 'secondary'}`}>
                    {ticket.priority || 'N/A'}
                  </span>
                </div>
                <p className="ticket-issue">{ticket.issue_description || 'No description'}</p>
                <div className="ticket-footer">
                  <span className={`status-badge bg-${ticket.status?.toLowerCase() || 'secondary'}`}>
                    {ticket.status || 'Open'}
                  </span>
                  <small>{new Date(ticket.created_at).toLocaleString()}</small>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="chat-panel">
          {selectedTicket ? (
            <SupportChatWidget ticketNumber={selectedTicket.ticket_number} isAgent agentEmail={agentEmail} />
          ) : (
            <div className="empty-chat-state">
              <i className="bi bi-chat-square-text empty-icon"></i>
              <h4>Select a Ticket</h4>
              <p>Choose a ticket from the sidebar to start chatting.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AgentDashboard;