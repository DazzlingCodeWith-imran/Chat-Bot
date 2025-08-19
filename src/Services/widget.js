import axios from 'axios';

const SUPPORT_DESK_BASE_URL = import.meta.env.VITE_SUPPORT_DESK_API_BASE_URL || 'https://supportdesk.fskindia.com';
const WS_BASE_URL = import.meta.env.VITE_SUPPORT_DESK_WS_BASE_URL || 'wss://supportdesk.fskindia.com';

const SupportApiClient = axios.create({
  baseURL: SUPPORT_DESK_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

SupportApiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    log('Request Interceptor - Token:', token ? 'Present' : 'Missing');
    if (token) {
      if (typeof token !== 'string' || token.trim() === '') {
        log('Invalid token found in localStorage');
      } else {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } else {
      log('No access token found in localStorage');
    }
    if (config.headers['Content-Type'] === 'multipart/form-data') {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => {
    log('Request interceptor error:', error);
    return Promise.reject(error);
  }
);


// Conditional logging for development only
const log = process.env.NODE_ENV === 'development' ? console.log : () => { };

// Handle API errors consistently
const handleApiError = (error) => {
  log('[widget.js] API Error:', error.response || error);
  if (error.code === 'ERR_NETWORK') {
    throw new Error('Network error: Unable to connect to the server.');
  }
  if (error.response?.status === 401) {
    log('[widget.js] 401 Unauthorized - Token may be invalid');
    throw new Error('Unauthorized access. Please verify your credentials.');
  }
  if (error.response?.status === 403) {
    log('[widget.js] 403 Forbidden - Check permissions:', {
      headers: error.config?.headers,
      data: error.config?.data,
      response: error.response?.data,
    });
    throw new Error('Forbidden access. Please verify your permissions.');
  }
  if (error.response?.status === 404) {
    log('[widget.js] 404 Not Found:', error.response.data);
    throw new Error(error.response.data.detail || 'Resource not found. Please check ticket details or contact support.');
  }
  if (error.response?.status === 422) {
    log('[widget.js] 422 Unprocessable Content - Full Response:', JSON.stringify(error.response.data, null, 2));
    const details = error.response.data.detail;
    if (Array.isArray(details)) {
      throw new Error(details.map((e) => e.msg).join(', '));
    }
    throw new Error(details || 'Invalid input provided. Please check the request data.');
  }
  throw new Error(error.response?.data?.detail || error.message || 'An unexpected error occurred.');
};

// Retry logic with debounce
let lastSubmission = 0;
const DEBOUNCE_MS = 5000; // 5 seconds debounce
const withRetry = async (fn, retries = 3, delay = 1000) => {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i < retries - 1) {
        log(`[widget.js] Retry ${i + 1}/${retries}:`, err);
        await new Promise((resolve) => setTimeout(resolve, delay));
      } else {
        throw err;
      }
    }
  }
};

// Support Desk API methods
export const initiateSupportRequest = async (formData) => {
  try {
    if (!formData.site_id || !formData.department_id) {
      throw new Error('Site ID and department ID are required.');
    }
    // Debounce to prevent rapid submissions
    const now = Date.now();
    if (now - lastSubmission < DEBOUNCE_MS) {
      log('[widget.js] Submission debounced:', formData);
      throw new Error('Please wait a few seconds before creating another ticket.');
    }
    // Check for existing ticket to prevent duplicates
    const authData = JSON.parse(localStorage.getItem('auth') || '{}');
    const email = authData.sub || formData.agent_email || formData.user_info?.email || 'sundeepsingh.ca@gmail.com'; // Use authenticated user email
    const existingTickets = await SupportApiClient.get('/support-messages/support_requests', {
      params: { agent_email: email, site_id: formData.site_id || '13' },
    });
    const duplicateTicket = existingTickets.data.find((ticket) => {
      const ticketCreated = new Date(ticket.created_at).getTime();
      const formCreated = formData.created_at ? new Date(formData.created_at).getTime() : now;
      const timeDiff = Math.abs(ticketCreated - formCreated);
      return (
        ticket.name === formData.user_info?.name &&
        ticket.mobile === formData.user_info?.mobile &&
        ticket.issue_description === formData.issue?.description &&
        timeDiff < 60000 // Within 1 minute
      );
    });
    if (duplicateTicket) {
      log('[widget.js] Duplicate ticket detected:', duplicateTicket.ticket_number, {
        name: duplicateTicket.name,
        mobile: duplicateTicket.mobile,
        issue_description: duplicateTicket.issue_description,
        created_at: duplicateTicket.created_at,
      });
      return duplicateTicket;
    }
    try {
      // Log API key, token, and payload
      console.log('[widget.js] Request Headers:', {
        Authorization: SupportApiClient.defaults.headers.common['Authorization'] || 'Not set',
        'X-API-Key': import.meta.env.VITE_API_KEY || 'Not set',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      });
      console.log('[widget.js] Sending initiateSupportRequest payload:', JSON.stringify(formData, null, 2));
      const response = await SupportApiClient.post('/support/initiate-support-request', {
        ...formData,
        site_id: '13',
        status: 'initiated',
        agent_email: email, // Ensure agent_email matches authenticated user
        user_info: {
          ...formData.user_info,
          email: email // Align user_info.email with authenticated user
        }
      });
      log('[widget.js] initiateSupportRequest Response:', response.data);
      lastSubmission = now;
      if (response.data.token) {
        localStorage.setItem('accessToken', response.data.token);
      }
      localStorage.setItem('agent_email', email);
      localStorage.setItem('ticket_number', response.data.ticket_number);
      return response.data;
    } catch (error) {

      if (error.response?.status === 403) {
        console.error('[widget.js] 403 Forbidden on initiateSupportRequest:', {
          headers: error.response?.headers,
          data: error.response?.data,
          status: error.response?.status,
          requestHeaders: error.config?.headers,
          payload: JSON.stringify(formData, null, 2),
          errorMessage: error.response?.data?.detail || 'No detail provided'
        });
        throw new Error(`Forbidden: Unable to create ticket. Please verify your credentials. ${error.response?.data?.detail || ''}`);
      }
      if (error.response?.status === 404) {
        log('[widget.js] Trying alternative ticket creation endpoint');
        try {
          console.log('[widget.js] Using API Key for alternative endpoint:', SupportApiClient.defaults.headers.common['Authorization'] || 'Not set');
          console.log('[widget.js] Sending alternative endpoint payload:', JSON.stringify(formData, null, 2));
          const altResponse = await SupportApiClient.post('/support/api/v1/tickets', {
            ...formData,
            site_id: '13',
            status: 'initiated',
            agent_email: email, // Ensure agent_email matches authenticated user
            user_info: {
              ...formData.user_info,
              email: email // Align user_info.email with authenticated user
            }
          });
          log('[widget.js] Alternative initiateSupportRequest Response:', altResponse.data);
          lastSubmission = now;
          if (altResponse.data.token) {
            localStorage.setItem('accessToken', altResponse.data.token);
          }
          localStorage.setItem('agent_email', email);
          localStorage.setItem('ticket_number', altResponse.data.ticket_number);
          return altResponse.data;
        } catch (altError) {
          console.error('[widget.js] Alternative endpoint error:', {
            headers: altError.response?.headers,
            data: altError.response?.data,
            status: altError.response?.status,
            requestHeaders: altError.config?.headers,
            payload: JSON.stringify(formData, null, 2),
            errorMessage: altError.response?.data?.detail || 'No detail provided'
          });
          throw new Error('Both ticket creation endpoints failed. Please contact support.');
        }
      }
      throw error;
    }
  } catch (error) {
    console.error('[widget.js] Initiate Support Request Error:', {
      message: error.message,
      response: error.response?.data,
      status: error.response?.status,
      requestHeaders: error.config?.headers
    });
    throw new Error(error.message || 'Failed to create ticket. Please try again or contact support.');
  }
};

export const getSocketUrl = async (ticketNumber) => {
  try {
    if (!ticketNumber || typeof ticketNumber !== 'string' || ticketNumber.trim() === '') {
      throw new Error('Invalid ticket number provided.');
    }
    console.log('[widget.js] Fetching WebSocket URL for ticket:', ticketNumber);
    const response = await SupportApiClient.get(`/support/get-socket-url/${ticketNumber}`);
    log('[widget.js] getSocketUrl Response:', response.data);
    console.log('[widget.js] Raw WebSocket URL:', response.data.websocket_url);
    if (!response.data.websocket_url || typeof response.data.websocket_url !== 'string') {
      throw new Error('Expected a valid WebSocket URL string');
    }
    // Convert relative URL to absolute with wss://
    let websocketUrl = response.data.websocket_url;
    if (!websocketUrl.startsWith('wss://') && !websocketUrl.startsWith('ws://')) {
      const baseUrl = import.meta.env.VITE_SUPPORT_DESK_API_BASE_URL || 'https://supportdesk.fskindia.com';
      // Ensure wss:// and correct path
      websocketUrl = `wss://${baseUrl.replace(/^https?:\/\//, '')}${websocketUrl.startsWith('/') ? websocketUrl : '/' + websocketUrl}`;
      log('[widget.js] Converted WebSocket URL:', websocketUrl);
    }
    // Ensure wss:// protocol (replace ws:// if present)
    if (websocketUrl.startsWith('ws://')) {
      websocketUrl = websocketUrl.replace('ws://', 'wss://');
      log('[widget.js] Upgraded WebSocket URL to wss://:', websocketUrl);
    }
    if (response.data.status && response.data.status !== 'initiated') {
      log('[widget.js] Ticket not active:', { ticketNumber, status: response.data.status });
      throw new Error('WebSocket unavailable: Ticket is not active.');
    }
    return {
      websocket_url: websocketUrl,
      ticket_number: ticketNumber,
      token: response.data.token || localStorage.getItem('accessToken'),
      site_id: '13',
      status: response.data.status || 'initiated'
    };
  } catch (error) {
    console.error('[widget.js] getSocketUrl Error:', {
      message: error.message,
      response: error.response?.data,
      status: error.response?.status,
      headers: error.config?.headers
    });
    if (error.response?.status === 404 || error.message.includes('Ticket not active')) {
      throw new Error('Ticket not found or not active. Please check the ticket number.');
    }
    if (error.response?.status === 403) {
      throw new Error('Forbidden: Unable to fetch WebSocket URL. Please verify your credentials.');
    }
    throw new Error(error.message || 'Failed to fetch WebSocket URL. Please contact support.');
  }
};

export const getMessages = async ({ ticket_number }) => {
  try {
    if (!ticket_number) {
      throw new Error('Ticket number is required.');
    }
    const response = await withRetry(async () => {
      const res = await SupportApiClient.get('/support-messages/messages', {
        params: { ticket_number },
      });
      if (!Array.isArray(res.data)) {
        throw new Error('Expected an array of messages');
      }
      return res;
    });
    log('[widget.js] getMessages Response:', response.data);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
};

export const requestHumanAgent = async ({ ticket_number, agent_email }) => {
  try {
    if (!ticket_number) {
      throw new Error('Ticket number is required.');
    }
    if (!agent_email) {
      throw new Error('Agent email is required for human handoff.');
    }
    const response = await withRetry(async () => {
      return await SupportApiClient.post(
        '/support/handoff-to-human',
        { site_id: '13', agent_email },
        { params: { ticket_number } }
      );
    });
    log('[widget.js] requestHumanAgent Response:', response.data);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
};

export const closeConversation = async ({ ticket_number, feedback }) => {
  try {
    if (!ticket_number) {
      throw new Error('Ticket number is required.');
    }
    const response = await withRetry(async () => {
      return await SupportApiClient.post('/support/close-conversation', { ticket_number, user_feedback: feedback });
    });
    log('[widget.js] closeConversation Response:', response.data);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
};

export const getShortcuts = async (site_id) => {
  try {
    const response = await withRetry(async () => {
      return await SupportApiClient.get(`/support-messages/shortcuts/${site_id}`);
    });
    log('[widget.js] getShortcuts Response:', response.data);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
};

export const searchShortcuts = async (site_id, query) => {
  try {
    const response = await withRetry(async () => {
      return await SupportApiClient.get(`/support-messages/shortcuts/search/${site_id}`, {
        params: { query },
      });
    });
    log('[widget.js] searchShortcuts Response:', response.data);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
};

export const createShortcut = async (data) => {
  try {
    const response = await withRetry(async () => {
      return await SupportApiClient.post('/support-messages/shortcuts', data);
    });
    log('[widget.js] createShortcut Response:', response.data);
    return response.data;
  } catch (error) {
    // CHANGE: Updated logging to reflect correct field names (shortcut_name, message_content)
    if (error.response && error.response.status === 422) {
      console.error('[widget.js] createShortcut 422 Error Details:', {
        message: error.message,
        response: error.response.data,
        requestData: {
          shortcut_name: data.shortcut_name,
          message_content: data.message_content,
          site_id: data.site_id
        }
      });
    }
    throw handleApiError(error);
  }
};
export const getSupportRequests = async ({ agent_email, ticket_number } = {}) => {
  try {
    const response = await withRetry(async () => {
      return await SupportApiClient.get('/support-messages/support_requests', {
        params: {
          agent_email,
          ticket_number,
          site_id: localStorage.getItem('site_id') || '13',
        },
      });
    });
    // log('[widget.js] getSupportRequests Response:', response.data);
    return response.data;
  } catch (error) {
    throw handleApiError(error);
  }
};

export const uploadSupportFile = async (file, ticketNumber) => {
  try {
    if (!file) {
      throw new Error('No file selected.');
    }
    const validTypes = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!validTypes.includes(file.type)) {
      throw new Error('Supported files: JPG, PNG, PDF.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('File size exceeds 5MB limit.');
    }
    if (!ticketNumber) {
      throw new Error('Invalid ticket number.');
    }

    // Generate a unique filename
    const extension = file.name.split('.').pop();
    const filename = `${ticketNumber}_${Date.now()}_${Math.random().toString(36).substring(2, 15)}.${extension}`;
    
    // Convert file to base64
    const base64Content = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });

    log('[widget.js] uploadSupportFile: File encoded as base64', { filename, ticketNumber });
    return {
      filename,
      content: base64Content,
    };
  } catch (error) {
    log('[widget.js] uploadSupportFile Error:', error);
    throw error;
  }
};

export const connectWebSocket = (ticketNumber, token, onMessage, onOpen, onClose, onError) => {
  if (!ticketNumber || !token) {
    console.error('[widget.js] [connectWebSocket] Invalid ticketNumber or token:', { ticketNumber, token });
    throw new Error('Invalid ticket number or token.');
  }
  const websocketUrl = `wss://supportdesk.fskindia.com/support/ws/${ticketNumber}?token=${encodeURIComponent(token)}`;
  console.log('[widget.js] [connectWebSocket] Connecting to:', websocketUrl);
  const ws = new WebSocket(websocketUrl);
  ws.onopen = () => {
    console.log('[widget.js] [connectWebSocket] WebSocket connected');
    if (onOpen) onOpen();
  };
  ws.onmessage = (event) => {
    try {
      const message = JSON.parse(event.data);
      console.log('[widget.js] [connectWebSocket] WebSocket message received:', message);
      if (onMessage) onMessage(message);
    } catch (err) {
      console.error('[widget.js] [connectWebSocket] WebSocket message parse error:', err);
    }
  };
  ws.onclose = (event) => {
    console.log('[widget.js] [connectWebSocket] WebSocket disconnected: Code=', event.code, 'Reason=', event.reason);
    if (onClose) onClose(event);
  };
  ws.onerror = (error) => {
    console.error('[widget.js] [connectWebSocket] WebSocket error:', error);
    if (onError) onError(error);
  };
  return ws;
};

const addTokenInterceptor = (client) =>
  client.interceptors.request.use(
    (config) => {
      const token = localStorage.getItem('accessToken');
      const apiKey = import.meta.env.VITE_API_KEY || '70Ohxq3TjJf5jmRHFIHrdzyb6gqJYkku';
      const authData = JSON.parse(localStorage.getItem('auth') || '{}');
      const userEmail = authData.sub || localStorage.getItem('agent_email') || 'sundeepsingh.ca@gmail.com';
      log('[widget.js] Request Interceptor - Token Present:', !!token, 'API Key:', '[REDACTED]', 'User Email:', userEmail);
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        log('[widget.js] Set Authorization header:', `Bearer ${token.substring(0, 20)}...`);
      } else {
        log('[widget.js] No access token found in localStorage, using API Key');
        config.headers['X-API-Key'] = apiKey;
      }
      config.headers['X-User-Email'] = userEmail;
      // Log Origin header for debugging
      // config.headers['Origin'] = window.location.origin || 'unknown';
      // log('[widget.js] Request Origin:', config.headers['Origin']);
      return config;
    },
    (error) => {
      log('[widget.js] Request interceptor error:', error);
      return Promise.reject(error);
    }
  );

addTokenInterceptor(SupportApiClient);
export default SupportApiClient;