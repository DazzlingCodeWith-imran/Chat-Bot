import React, { useState, useEffect } from "react";
import { DropdownToggle, DropdownMenu, UncontrolledDropdown } from "reactstrap";
import Icon from "@/components/icon/Icon";
import axios from "axios";
import { NavLink, useNavigate } from "react-router-dom";
import { v4 as uuidv4 } from "uuid";
import { toast } from 'react-toastify';
import NotificationService from "../../../../Services/NotificationService";

const BASE_URL_USER = "https://chatsupport.fskindia.com";

const formatDateTime = (timestamp) => {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const isToday = date.toDateString() === today.toDateString();
  const isYesterday = date.toDateString() === yesterday.toDateString();

  const timeStr = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).toUpperCase();
  if (isToday) return `Today, ${timeStr}`;
  if (isYesterday) return `Yesterday, ${timeStr}`;
  return `${date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).split("/").join("/")}, ${timeStr}`;
};

const NotificationItem = ({ icon, iconStyle, text, time, timestamp, type, id, ticket_number }) => {
  const navigate = useNavigate();
  return (
    <div
      className="nk-notification-item d-flex align-items-center p-2"
      key={id}
      id={id}
      onClick={() => {
        if (ticket_number) {
          console.log(`[Notification] Navigating to chat for ticket: ${ticket_number}`);
          navigate(`/chat/${ticket_number}`);
        }
      }}
      style={{ cursor: ticket_number ? 'pointer' : 'default' }}
    >
      <div className="nk-notification-icon me-2">
        <Icon name={icon} className={`icon-circle ${iconStyle || ""}`} />
      </div>
      <div className="nk-notification-content flex-grow-1">
        <div className="nk-notification-text">{text}</div>
        <div className="nk-notification-time text-muted small">
          {timestamp ? formatDateTime(timestamp) : time || ""}
          {type === "agent" && <span className="ms-1 badge badge-sm badge-info">Agent</span>}
        </div>
      </div>
    </div>
  );
};

const Notification = () => {
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState("Connecting...");
  const [user, setUser] = useState(null);
  const title = "Notifications";
  const navigate = useNavigate();

  const fetchUserDetails = async (token) => {
    try {
      console.log("[Notification] Fetching user details");
      const response = await axios.get(`${BASE_URL_USER}/users/me`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      console.log("[Notification] User details fetched:", response.data);
      localStorage.setItem("auth", JSON.stringify({
        sub: response.data.sub,
        exp: response.data.exp,
        user: response.data.user,
      }));
      return response.data.user;
    } catch (err) {
      console.error("[Notification] Error fetching user details:", {
        status: err.response?.status,
        message: err.message,
        details: err.response?.data?.detail || "No details",
      });
      toast.error("Failed to load user details.");
      return null;
    }
  };

  useEffect(() => {
    console.log('[Notification] useEffect triggered. localStorage:', {
      userEmail: localStorage.getItem("userEmail"),
      userId: localStorage.getItem("userId"),
      accessToken: !!localStorage.getItem("accessToken") ? "Set" : "Not set",
      auth: localStorage.getItem("auth"),
    });

    const token = localStorage.getItem("accessToken");
    let savedAuth;
    try {
      savedAuth = JSON.parse(localStorage.getItem("auth") || "{}");
    } catch (e) {
      console.error("[Notification] Error parsing auth from localStorage:", e);
      savedAuth = {};
    }

    if (!token) {
      console.warn('[Notification] Missing token');
      setError("Please log in to view notifications.");
      setConnectionStatus("Disconnected");
      return;
    }

    const loadUserAndNotifications = async () => {
      try {
        let currentUser = savedAuth.user;
        console.log("[Notification] Saved auth user:", currentUser);

        if (!currentUser?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentUser.email)) {
          console.log("[Notification] User data incomplete or invalid, fetching from API");
          const userData = await fetchUserDetails(token);
          if (!userData) {
            setError("Failed to fetch user details.");
            setConnectionStatus("Disconnected");
            return;
          }
          currentUser = userData;
        }

        setUser(currentUser);

        if (!currentUser?.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentUser.email)) {
          console.log(`[Notification] Invalid agent_email: ${currentUser?.email}`);
          setNotifications([]);
          setError("Notifications are only available for valid agent emails.");
          return;
        }

        console.log(`[Notification] Agent detected (email: ${currentUser.email}). Loading notifications`);
        // CHANGED: Clear stale notifications
        localStorage.removeItem(`notifications_${currentUser.email}`);
        setNotifications([]);

        await NotificationService.initialize(currentUser.email, token);

        const supportRequestCallback = (notification) => {
          // CHANGED: Handle all notifications based on message content
          const newNotification = {
            id: notification.id,
            icon: notification.message?.toLowerCase().includes("handoff") ? "user" : "bell",
            iconStyle: notification.message?.toLowerCase().includes("handoff") ? "bg-primary" : "bg-warning",
            text: notification.message || `New support request: ${notification.ticket_number}`,
            timestamp: notification.timestamp || new Date().toISOString(),
            type: "agent",
            ticket_number: notification.ticket_number
          };
          setNotifications((prev) => {
            const updated = [newNotification, ...prev.filter(n => n.id !== notification.id)].slice(0, 50);
            console.log(`[Notification] Added new notification: ${notification.message}, Total: ${updated.length}`);
            localStorage.setItem(`notifications_${currentUser.email}`, JSON.stringify(updated));
            return updated.slice(0, 5);
          });
        };
        NotificationService.subscribe("notification", supportRequestCallback);

        const connectionCallback = (data) => {
          setConnectionStatus(data.status);
        };
        NotificationService.subscribe("connection", connectionCallback);

        const errorCallback = (error) => {
          setError(error.message === "Unable to connect to notifications. Check console for details." ?
            "Notification service unavailable. Using cached notifications." :
            error.message);
        };
        NotificationService.subscribe("error", errorCallback);

        const agentNotifications = await NotificationService.fetchNotifications();
        setNotifications((prev) => {
          const merged = [...agentNotifications, ...prev.filter(n => n.icon !== "link")].slice(0, 50);          console.log(`[Notification] Merged ${agentNotifications.length} new notifications with ${prev.length} existing`);
          localStorage.setItem(`notifications_${currentUser.email}`, JSON.stringify(merged));
          return merged.slice(0, 5);
        });

        return () => {
          NotificationService.unsubscribe("notification", supportRequestCallback);
          NotificationService.unsubscribe("connection", connectionCallback);
          NotificationService.unsubscribe("error", errorCallback);
          NotificationService.close();
        };
      } catch (err) {
        console.error("[Notification] Load error:", err);
        setError("Failed to load notifications. Please try again.");
        setConnectionStatus("Disconnected");
      }
    };

    loadUserAndNotifications();
  }, []);

  const clearNotifications = () => {
    console.log(`[Notification] Clearing notifications for ${user?.email}`);
    setNotifications([]);
    localStorage.setItem(`notifications_${user?.email}`, "[]");
  };

  console.log(`[Notification] Rendering with ${notifications.length} notifications, error: ${error || "None"}`);

  return (
    <UncontrolledDropdown className="text-center">
      <DropdownToggle tag="a" className="dropdown-toggle nk-quick-nav-icon">
        <div className={`icon-status icon-status-${connectionStatus === "Connected" ? "success" : "danger"}`}>
          <Icon name="bell" />
          {notifications.length > 0 && (
            <span className="badge badge-dot badge-danger">{notifications.length}</span>
          )}
        </div>
      </DropdownToggle>
      <DropdownMenu end className="dropdown-menu-xl dropdown-menu-s1">
        <div className="dropdown-head">
          <span className="sub-title nk-dropdown-title">{title}</span>
          {notifications.length > 0 && (
            <a href="#" onClick={(e) => { e.preventDefault(); clearNotifications(); }}>
              Clear All
            </a>
          )}
        </div>
        <div className="dropdown-body">
          <div className="nk-notification">
            {error && (
              <div className="nk-notification-item p-2">
                <div className="nk-notification-content">
                  <div className="nk-notification-text text-danger">{error}</div>
                </div>
              </div>
            )}
            {!error && notifications.length > 0 ? (
              notifications.map((item) => (
                <NotificationItem
                  key={item.id}
                  id={item.id}
                  icon={item.icon}
                  iconStyle={item.iconStyle}
                  text={item.text}
                  time={item.time}
                  timestamp={item.timestamp}
                  type={item.type}
                  ticket_number={item.ticket_number}
                />
              ))
            ) : (
              !error && (
                <div className="nk-notification-item p-2">
                  <div className="nk-notification-content">
                    <div className="nk-notification-text">No new notifications</div>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
        <div className="dropdown-footer text-center my-2">
          <NavLink to="/view-all">View All</NavLink>
        </div>
      </DropdownMenu>
    </UncontrolledDropdown>
  );
};

export default Notification;