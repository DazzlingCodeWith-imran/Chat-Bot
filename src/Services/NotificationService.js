import axios from "axios";
import { v4 as uuidv4 } from "uuid";

const WS_BASE_URL = "wss://supportdesk.fskindia.com";
const BASE_URL_NOTIFY = "https://supportdesk.fskindia.com";

class NotificationService {
  constructor() {
    this.ws = null;
    this.subscribers = new Map();
    this.token = null;
    this.email = null;
    this.siteId = null;
    this.retryCount = 0;
    this.maxRetries = 5;
    this.generatedIds = new Set();
    this.isConnecting = false;
  }

  async initialize(email, token, siteId = '13') {
    if (!token || !email) {
      console.error("[NotificationService] Invalid email or token:", { email, token: token ? "Set" : "Unset" });
      throw new Error("Invalid email or token provided");
    }
    if (!siteId) {
      console.error("[NotificationService] Invalid site_id:", siteId);
      throw new Error("Invalid site_id provided");
    }
    if (this.email === email && this.siteId === siteId && this.ws && this.ws.readyState === WebSocket.OPEN) {
      console.log("[NotificationService] WebSocket already connected for", { email, siteId });
      return;
    }
    this.email = email;
    this.token = token;
    this.siteId = siteId;
    localStorage.removeItem(`notifications_${email}`);
    localStorage.removeItem('ticket_number');
    localStorage.setItem('site_id', siteId);
    console.log("[NotificationService] Initializing with:", { email, siteId });
    this.connectWebSocket();
  }

  connectWebSocket() {
    if (this.isConnecting) {
      console.log("[NotificationService] WebSocket connection already in progress");
      return;
    }
    if (this.ws && this.ws.readyState !== WebSocket.CLOSED) {
      console.log("[NotificationService] Closing existing WebSocket");
      this.ws.close();
    }
    this.isConnecting = true;
    console.log(`[NotificationService] Connecting WebSocket for ${this.email}, site_id: ${this.siteId}`);
    this.ws = new WebSocket(`${WS_BASE_URL}/support/ws/notifications/${encodeURIComponent(this.email)}`);

    this.ws.onopen = () => {
      console.log(`[NotificationService] WebSocket opened for ${this.email}`);
      this.ws.send(JSON.stringify({ token: this.token }));
      this.notifySubscribers("connection", { status: "Connected" });
      this.retryCount = 0;
      this.isConnecting = false;
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        console.log(`[NotificationService] WebSocket raw message:`, JSON.stringify(data, null, 2));
        if (data.agent_email && data.agent_email !== this.email) {
          console.log(`[NotificationService] Skipping notification: agent_email=${data.agent_email}, expected=${this.email}`);
          return;
        }
        const id = uuidv4();
        if (this.generatedIds.has(id)) {
          console.warn(`[NotificationService] Duplicate ID detected: ${id}`);
        }
        this.generatedIds.add(id);
        // CHANGED: Simplified type handling, all notifications use "notification" type
        const notificationData = {
          id,
          ticket_number: data.ticket_number,
          websocket_url: data.websocket_url,
          agent_email: data.agent_email || this.email,
          token: data.token,
          message: data.message || 
                   (data.type === "notification" ? `New support request: ${data.ticket_number}` : 
                    "Agent notification"),
          timestamp: data.datetime || data.timestamp || new Date().toISOString(),
          priority: data.priority,
          issue_description: data.issue_description,
          status: data.status,
          created_at: data.created_at || new Date().toISOString(),
          site_id: data.site_id || this.siteId
        };
        console.log(`[NotificationService] Generated ID ${id} for notification:`, JSON.stringify(notificationData, null, 2));
        this.notifySubscribers("notification", notificationData);
      } catch (err) {
        console.error("[NotificationService] WebSocket message parsing error:", err);
        this.notifySubscribers("error", { message: "Invalid notification received." });
      }
    };

    this.ws.onclose = (event) => {
      console.log(`[NotificationService] WebSocket closed: Code ${event.code}, Reason: ${event.reason || "Unknown"}`);
      this.notifySubscribers("connection", { status: "Disconnected" });
      this.isConnecting = false;
      if (this.retryCount < this.maxRetries) {
        const delay = 5000 * (this.retryCount + 1);
        console.log(`[NotificationService] Retrying WebSocket connection (${this.retryCount + 1}/${this.maxRetries}) in ${delay}ms`);
        setTimeout(() => {
          this.retryCount++;
          this.connectWebSocket();
        }, delay);
      } else {
        console.warn("[NotificationService] Max WebSocket retry attempts reached.");
        this.notifySubscribers("error", { message: "Unable to connect to notifications. Using cached notifications." });
      }
    };

    this.ws.onerror = (event) => {
      console.error("[NotificationService] WebSocket error:", {
        event,
        url: this.ws.url,
        token: this.token ? `Set (Length: ${this.token.length})` : "Unset",
        email: this.email,
        siteId: this.siteId,
        readyState: this.ws ? this.ws.readyState : "Unknown"
      });
      this.isConnecting = false;
      this.notifySubscribers("error", { message: "Unable to connect to notifications. Check console for details." });
    };
  }

  async fetchNotifications() {
    try {
      console.log(`[NotificationService] Fetching notifications for ${this.email}, site_id: ${this.siteId}`);
      // CHANGED: Fixed URL to use this.email instead of this.agent_email
      const response = await axios.get(`${BASE_URL_NOTIFY}/support/notifications/${encodeURIComponent(this.email)}`, {
        headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" },
        params: { site_id: this.siteId }
      });
      console.log(`[NotificationService] Fetch notifications response:`, JSON.stringify(response.data, null, 2));
      return response.data.map((notif) => {
        const id = notif.id || uuidv4();
        if (this.generatedIds.has(id)) {
          console.warn(`[NotificationService] Duplicate ID detected in fetch: ${id}`);
        }
        this.generatedIds.add(id);
        console.log(`[NotificationService] Generated ID ${id} for fetched notification`);
        return {
          id,
          icon: notif.message?.includes("handoff") ? "user" : "bell",
          iconStyle: notif.message?.includes("handoff") ? "bg-primary" : "bg-warning",
          text: notif.message || `New support request: ${notif.ticket_number}`,
          timestamp: notif.datetime || notif.timestamp || new Date().toISOString(),
          type: "agent",
          site_id: notif.site_id || this.siteId,
          ticket_number: notif.ticket_number,
          agent_email: notif.agent_email || this.email
        };
      });
    } catch (err) {
      console.error("[NotificationService] Fetch notifications error:", {
        status: err.response?.status,
        message: err.message,
        details: err.response?.data?.detail || "No details"
      });
      if (err.response?.status === 401) {
        this.notifySubscribers("error", { message: "Session expired. Please log in again." });
      }
      return [];
    }
  }

  async fetchTickets() {
    try {
      console.log(`[NotificationService] Fetching tickets for ${this.email}, site_id: ${this.siteId}`);
      const response = await axios.get(`${BASE_URL_NOTIFY}/support/tickets`, {
        params: { agent_email: this.email, site_id: this.siteId },
        headers: { Authorization: `Bearer ${this.token}`, Accept: "application/json" }
      });
      if (!Array.isArray(response.data)) {
        throw new Error("Expected an array of tickets");
      }
      const activeTickets = response.data.filter(ticket => ticket.status === 'initiated');
      console.log(`[NotificationService] Fetched ${activeTickets.length} active tickets:`, activeTickets.map(t => ({
        ticket_number: t.ticket_number,
        site_id: t.site_id,
        status: t.status
      })));
      return activeTickets.map(ticket => ({
        ticket_number: ticket.ticket_id || ticket.ticket_number,
        websocket_url: ticket.websocket_url,
        agent_email: ticket.agent_email,
        token: ticket.token,
        priority: ticket.priority || "Medium",
        issue_description: ticket.issue_description || "No description provided",
        status: ticket.status || "initiated",
        created_at: ticket.created_at || new Date().toISOString(),
        site_id: ticket.site_id
      }));
    } catch (err) {
      console.error("[NotificationService] Fetch tickets error:", {
        status: err.response?.status,
        message: err.message,
        details: err.response?.data?.detail || "No details"
      });
      if (err.response?.status === 401) {
        this.notifySubscribers("error", { message: "Session expired. Please log in again." });
      } else if (err.response?.status === 404) {
        this.notifySubscribers("error", { message: "Ticket endpoint not found. Contact support." });
      }
      return [];
    }
  }

  subscribe(type, callback) {
    if (!this.subscribers.has(type)) {
      this.subscribers.set(type, []);
    }
    this.subscribers.get(type).push(callback);
  }

  unsubscribe(type, callback) {
    const callbacks = this.subscribers.get(type) || [];
    this.subscribers.set(type, callbacks.filter(cb => cb !== callback));
  }

  notifySubscribers(type, data) {
    const callbacks = this.subscribers.get(type) || [];
    console.log(`[NotificationService] Notifying ${callbacks.length} subscribers for type: ${type}`, JSON.stringify(data, null, 2));
    callbacks.forEach((cb) => cb(data));
  }

  close() {
    if (this.ws) {
      console.log("[NotificationService] Closing WebSocket");
      this.ws.close();
      this.ws = null;
    }
    this.subscribers.clear();
    this.generatedIds.clear();
    this.isConnecting = false;
    this.siteId = null;
  }
}

export default new NotificationService();