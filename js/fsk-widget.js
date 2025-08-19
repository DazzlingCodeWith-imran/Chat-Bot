(function () {
    let ws;
    let backendUrl, departmentsUrl, supportRequestUrl, apiKey, widgetColor, logoUrl;
    let userData = {};
    let isChatInitialized = false;

    // const mimeTypes = {
    //     'txt': 'text/plain',
    //     'pdf': 'application/pdf',
    //     'jpg': 'image/jpeg',
    //     'jpeg': 'image/jpeg',
    //     'png': 'image/png',
    //     'doc': 'application/pdfclip',
    //     'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    // };
    async function uploadSupportFile(file, ticketNumber) {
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

            console.log('[fsk-widget.js] uploadSupportFile: File encoded as base64', { filename, ticketNumber });
            return {
                filename,
                content: base64Content,
            };
        } catch (error) {
            console.error('[fsk-widget.js] uploadSupportFile Error:', error);
            throw error;
        }
    }

    function initializeBot({ backend, departments, support, key, userDetails = {}, color = "#007bff", logo = "organization-logo.png" }) {
        backendUrl = backend;
        departmentsUrl = departments;
        supportRequestUrl = support || 'https://supportdesk.fskindia.com/support/initiate-support-request';
        apiKey = key;
        userData = userDetails;
        widgetColor = color;
        logoUrl = logo;
        // Clear stale localStorage data
        localStorage.removeItem('ticket_number');
        localStorage.removeItem('site_id');
        localStorage.removeItem('accessToken');
        localStorage.setItem('site_id', '10');
        console.log('FSK Widget initialized:', { backendUrl, departmentsUrl, supportRequestUrl, apiKey: null });
        createChatWidget();
    }

    async function getUserDeviceInfo() {
        try {
            const userAgent = navigator.userAgent;
            const ipData = await fetch('https://api64.ipify.org?format=json').then(res => res.json());
            return { userAgent, ip: ipData.ip };
        } catch (error) {
            console.error("Error getting device info:", error);
            return { userAgent: navigator.userAgent, ip: "unknown" };
        }
    }

    function createChatWidget() {
        const widget = document.createElement("div");
        widget.id = "chat-container";
        widget.innerHTML = `
            <style>
                @import url('https://fonts.googleapis.com/css2?family=Raleway:ital,wght@0,100..900;1,100..900&display=swap');
                body { font-family: "Raleway", sans-serif; }
                *, *:before, *:after { box-sizing: border-box; }
                #chat-container { pointer-events: none; }
                #chat-button {
                    bottom: 20px;
                    right: 20px;
                    background: ${widgetColor};
                    color: white;
                    padding: 10px 15px;
                    border-radius: 50px;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    font-size: 16px;
                    pointer-events: auto;
                    box-shadow: 0 0 10px gray;
                }
                #chat-widget {
                    position: fixed;
                    bottom: 80px;
                    right: 20px;
                    width: 350px;
                    max-height: 500px;
                    background: white;
                    border-radius: 10px;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.2);
                    display: none;
                    flex-direction: column;
                    overflow: hidden;
                    pointer-events: auto;
                }
                #chat-header {
                    background: ${widgetColor};
                    color: white;
                    padding: 10px;
                    font-weight: bold;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                }
                #chat-messages {
                    max-height: 300px;
                    overflow-y: auto;
                    padding: 10px;
                    display: flex;
                    flex-direction: column;
                    gap: 10px;
                }
                .message {
                    padding: 10px;
                    border-radius: 10px 10px 0px 10px;
                    max-width: 80%;
                    word-wrap: break-word;
                }
                .message.system {
                    background: #f0f0f0;
                    color: #333;
                    align-self: center;
                }
                .message.user {
                    background: ${widgetColor};
                    color: white;
                    align-self: flex-end;
                }
                .message.agent {
                    background: #e6f7ff;
                    color: #007bff;
                    align-self: flex-start;
                    border-radius: 10px 10px 10px 0px;
                }
                .attachment-file {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(255, 255, 255, 0.1);
                    padding: 8px;
                    border-radius: 5px;
                    border: 1px solid rgba(255, 255, 255, 0.3);
                }
                .attachment-file a {
                    color: inherit;
                    text-decoration: none;
                    font-size: 14px;
                }
                .attachment-file i {
                    font-size: 16px;
                }
                .attachment-image {
                    max-width: 100px;
                    max-height: 100px;
                    border-radius: 5px;
                    object-fit: cover;
                }
                .typing-bubble {
                    display: flex;
                    align-items: center;
                    gap: 5px;
                    padding: 10px;
                    background: #e6f7ff;
                    border-radius: 15px;
                    max-width: 80%;
                    align-self: flex-start;
                }
                .typing-bubble span {
                    width: 8px;
                    height: 8px;
                    background: #007bff;
                    border-radius: 50%;
                    animation: typing 1s infinite;
                }
                .typing-bubble span:nth-child(2) { animation-delay: 0.2s; }
                .typing-bubble span:nth-child(3) { animation-delay: 0.4s; }
                @keyframes typing {
                    0%, 100% { transform: translateY(0); }
                    50% { transform: translateY(-5px); }
                }
                @media (max-width: 400px) {
                    #chat-widget {
                        width: 90%;
                        right: 5%;
                    }
                }
            </style>
            <div id="chat-button">
                <i class="bi bi-chat-dots-fill"></i>Chat with us
            </div>
            <div id="chat-widget">
                <div id="chat-header">
                    <span>Support Chat</span>
                    <div>
                        <button id="minimize-chat" class="btn btn-sm btn-light"><i class="bi bi-dash"></i></button>
                        <button id="close-chat" class="btn btn-sm btn-danger"><i class="bi bi-x"></i></button>
                    </div>
                </div>
                <div id="chat-messages"></div>
            </div>
        `;
        document.body.appendChild(widget);

        document.getElementById("chat-button").addEventListener("click", () => {
            if (isChatInitialized) {
                document.getElementById("chat-widget").style.display = "flex";
            } else {
                openChat();
            }
        });

        document.getElementById("close-chat").addEventListener("click", () => {
            document.getElementById("chat-widget").style.display = "none";
        });

        document.getElementById("minimize-chat").addEventListener("click", () => {
            const chatMessages = document.getElementById("chat-messages");
            chatMessages.style.display = chatMessages.style.display === "none" ? "block" : "none";
        });
    }

    function openChat() {
        document.getElementById("chat-widget").style.display = "flex";

        if (!userData || Object.keys(userData).length === 0) {
            const chatMessages = document.getElementById("chat-messages");
            chatMessages.innerHTML = `
                <p>Please provide your details to proceed:</p>
                <form id="user-details-form" style="display: flex; flex-direction: column; gap: 10px;">
                    <input type="text" id="user-name" placeholder="Name" required style="outline: none; font-size: 13px; padding: 5px; border: 1px solid #ccc; border-radius: 5px;">
                    <input type="email" id="user-email" placeholder="Email" required style="outline: none; font-size: 13px; padding: 5px; border: 1px solid #ccc; border-radius: 5px;">
                    <input type="tel" id="user-mobile" placeholder="Mobile Number" required style="outline: none; font-size: 13px; padding: 5px; border: 1px solid #ccc; border-radius: 5px;">
                    <button type="submit" style="outline: none; font-size: 13px; padding: 10px; background: ${widgetColor}; color: white; border: none; border-radius: 5px; cursor: pointer;">Submit</button>
                </form>
            `;
            requestAnimationFrame(() => {
                chatMessages.scrollTop = chatMessages.scrollHeight;
            });

            document.getElementById("user-details-form").addEventListener("submit", (event) => {
                event.preventDefault();
                const name = document.getElementById("user-name").value;
                const email = document.getElementById("user-email").value;
                const mobile = document.getElementById("user-mobile").value;

                userData = { name, email, mobile };
                loadDepartments();
            });
        } else {
            loadDepartments();
        }
    }

    function loadDepartments() {
        const chatMessages = document.getElementById("chat-messages");
        chatMessages.innerHTML = "<p>Loading departments...</p>";
        requestAnimationFrame(() => {
            chatMessages.scrollTop = chatMessages.scrollHeight;
        });

        fetch(departmentsUrl, {
            headers: { "x-api-key": `${apiKey}` }
        })
            .then(response => {
                console.log(`Fetching departments from ${departmentsUrl}, Status: ${response.status}`);
                if (!response.ok) {
                    return response.text().then(text => {
                        throw new Error(`HTTP ${response.status}: ${response.statusText} - ${text}`);
                    });
                }
                return response.json();
            })
            .then(data => {
                console.log("Departments data:", data);
                if (!Array.isArray(data)) {
                    throw new Error("Invalid response: Expected an array of departments");
                }
                if (data.length === 0) {
                    chatMessages.innerHTML = "<p>No departments available. Please contact support.</p>";
                    return;
                }
                chatMessages.innerHTML = "<p>Select a department to start:</p>";

                const departmentGrid = document.createElement("div");
                departmentGrid.style.display = "grid";
                departmentGrid.style.gridTemplateColumns = "repeat(auto-fit, minmax(100px, 1fr))";
                departmentGrid.style.gap = "10px";
                departmentGrid.style.padding = "10px";

                data.forEach(department => {
                    const tile = document.createElement("div");
                    tile.style.border = `1px solid ${widgetColor}`;
                    tile.style.borderRadius = "8px";
                    tile.style.padding = "10px";
                    tile.style.textAlign = "center";
                    tile.style.cursor = "pointer";
                    tile.style.backgroundColor = "#f9f9f9";
                    tile.style.transition = "transform 0.2s, box-shadow 0.2s";
                    tile.style.textTransform = "capitalize";

                    tile.textContent = department.name;

                    tile.addEventListener("mouseover", () => {
                        tile.style.transform = "scale(1.05)";
                        tile.style.boxShadow = "0 4px 8px rgba(0, 0, 0, 0.2)";
                    });

                    tile.addEventListener("mouseout", () => {
                        tile.style.transform = "scale(1)";
                        tile.style.boxShadow = "none";
                    });

                    tile.addEventListener("click", () => {
                        chatMessages.innerHTML = `
                            <p>Please describe your issue:</p>
                            <form id="issue-description-form" style="display: flex; flex-direction: column; gap: 10px;">
                                <textarea id="issue-description" placeholder="Describe your issue..." required style="outline: none; padding: 5px; border: 1px solid #ccc; border-radius: 5px;"></textarea>
                                <button type="submit" style="outline: none; font-size: 13px; padding: 10px; background: ${widgetColor}; color: white; border: none; border-radius: 5px; cursor: pointer;">Submit</button>
                            </form>
                        `;
                        requestAnimationFrame(() => {
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        });

                        document.getElementById("issue-description-form").addEventListener("submit", async (event) => {
                            event.preventDefault();
                            const issueDescription = document.getElementById("issue-description").value;
                            const submitButton = event.target.querySelector("button[type='submit']");

                            submitButton.disabled = true;
                            submitButton.textContent = "Submitting...";

                            try {
                                const deviceInfo = await getUserDeviceInfo();
                                const response = await fetch(supportRequestUrl, {
                                    method: "POST",
                                    headers: {
                                        "Content-Type": "application/json",
                                        "x-api-key": apiKey
                                    },
                                    body: JSON.stringify({
                                        name: userData.name,
                                        email: userData.email,
                                        mobile: userData.mobile,
                                        token: userData.token || "",
                                        department_id: department.id,
                                        issue_description: issueDescription,
                                        priority: "medium",
                                        device_info: deviceInfo,
                                        site_id: localStorage.getItem('site_id') || '10'
                                    })
                                });

                                if (!response.ok) {
                                    const text = await response.text();
                                    throw new Error(`HTTP ${response.status}: ${response.statusText} - ${text}`);
                                }

                                const data = await response.json();
                                const { ticket_number, websocket_url, agent_email, token } = data;

                                localStorage.setItem('ticket_number', ticket_number);
                                localStorage.setItem('accessToken', token);
                                localStorage.setItem('agent_email', agent_email || '');
                                localStorage.setItem('site_id', '10');

                                chatMessages.innerHTML = `
                                    <p>Support request initialized successfully. Your ticket number is: ${ticket_number}</p>
                                    <p>Connecting to an agent...</p>
                                `;
                                requestAnimationFrame(() => {
                                    chatMessages.scrollTop = chatMessages.scrollHeight;
                                });

                                setupWebSocket(ticket_number, websocket_url, token);
                            } catch (error) {
                                console.error("Support request error:", error);
                                chatMessages.innerHTML = `<p>Error initializing support request: ${error.message}. Please check if the endpoint ${supportRequestUrl} is correct or contact support.</p>`;
                                requestAnimationFrame(() => {
                                    chatMessages.scrollTop = chatMessages.scrollHeight;
                                });
                            } finally {
                                submitButton.disabled = false;
                                submitButton.textContent = "Submit";
                            }
                        });
                    });

                    departmentGrid.appendChild(tile);
                });

                chatMessages.appendChild(departmentGrid);
                requestAnimationFrame(() => {
                    chatMessages.scrollTop = chatMessages.scrollHeight;
                });
            })
            .catch(error => {
                console.error("Error fetching departments:", error);
                const errorMessage = error.message.includes("Site not found")
                    ? "This site is not registered. Please contact support to verify your domain."
                    : `Error loading departments: ${error.message}. Please try again or contact support.`;
                chatMessages.innerHTML = `<p>${errorMessage}</p>`;
                requestAnimationFrame(() => {
                    chatMessages.scrollTop = chatMessages.scrollHeight;
                });
            });
    }

    function setupWebSocket(ticketNumber, websocketUrl, token) {
        const chatMessages = document.getElementById("chat-messages");
        let reconnectAttempts = 0;
        const maxReconnectAttempts = 5;
        const reconnectDelay = 3000;

        function connectWebSocket() {
            const secureWebSocketUrl = websocketUrl.replace(/^ws:\/\//, 'wss://');
            ws = new WebSocket(`${secureWebSocketUrl}?token=${encodeURIComponent(token)}`);

            ws.onopen = () => {
                chatMessages.innerHTML += `<div class="message system">Connected to the chat.</div>`;
                requestAnimationFrame(() => {
                    chatMessages.scrollTop = chatMessages.scrollHeight;
                });
                enableChatInput(ticketNumber);
                isChatInitialized = true;
                reconnectAttempts = 0;
            };

            ws.onmessage = (event) => {
                const data = JSON.parse(event.data);
                const { sender, content, message_type, attachment, filename } = data;
                const messageClass = sender === "system" ? "system" : sender === userData.email ? "user" : "agent";

                if (sender !== userData.email && sender !== "system") {
                    const typingBubble = document.querySelector(".typing-bubble");
                    if (typingBubble) typingBubble.remove();
                }

               if (message_type === "file_upload" && filename) {
                    const downloadUrl = `https://supportdesk.fskindia.com/support/serve-file/${filename}`;
                    chatMessages.innerHTML += `
                        <div class="message ${messageClass}">
                            <div class="attachment-file">
                                <i class="bi bi-file-earmark"></i>
                                <a href="${downloadUrl}" download="${filename}">${filename}</a>
                            </div>
                        </div>`;
                } else {
                    chatMessages.innerHTML += `<div class="message ${messageClass}">${content}</div>`;
                }
                requestAnimationFrame(() => {
                    chatMessages.scrollTop = chatMessages.scrollHeight;
                });
            };

            ws.onerror = (error) => {
                console.error("WebSocket error:", error);
                chatMessages.innerHTML += `<div class="message system">Error connecting to the chat: ${error.message || 'Unknown error'}</div>`;
                requestAnimationFrame(() => {
                    chatMessages.scrollTop = chatMessages.scrollHeight;
                });
                const typingBubble = document.querySelector(".typing-bubble");
                if (typingBubble) typingBubble.remove();
            };

            ws.onclose = () => {
                chatMessages.innerHTML += `<div class="message system">Chat session ended. Attempting to reconnect...</div>`;
                requestAnimationFrame(() => {
                    chatMessages.scrollTop = chatMessages.scrollHeight;
                });
                isChatInitialized = false;
                const typingBubble = document.querySelector(".typing-bubble");
                if (typingBubble) typingBubble.remove();

                if (reconnectAttempts < maxReconnectAttempts) {
                    reconnectAttempts++;
                    setTimeout(() => {
                        chatMessages.innerHTML += `<div class="message system">Reconnecting... (Attempt ${reconnectAttempts}/${maxReconnectAttempts})</div>`;
                        requestAnimationFrame(() => {
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        });
                        connectWebSocket();
                    }, reconnectDelay);
                } else {
                    chatMessages.innerHTML += `<div class="message system">Failed to reconnect after ${maxReconnectAttempts} attempts. Please refresh the page or try again later.</div>`;
                    requestAnimationFrame(() => {
                        chatMessages.scrollTop = chatMessages.scrollHeight;
                    });
                }
            };
        }

        connectWebSocket();
    }

    function enableChatInput(ticketNumber) {
        const chatWidget = document.getElementById("chat-widget");

        chatWidget.style.position = "relative";

        let chatFooter = document.getElementById("chat-footer");
        if (!chatFooter) {
            chatFooter = document.createElement("div");
            chatFooter.id = "chat-footer";
            chatFooter.style.cssText = `
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 10px;
                border-top: 1px solid #ccc;
                background: #f9f9f9;
                width: 100%;
                flex-wrap: wrap;
            `;
            chatWidget.appendChild(chatFooter);
        }

        chatFooter.innerHTML = `
            <input type="file" id="chat-attachment" style="display: none;">
            <input type="text" id="chat-input" placeholder="Type a message..." style="outline: none; flex-grow: 1; padding: 8px; border: 1px solid #ccc; border-radius: 5px;">
            <button id="send-attachment" style="outline: none; padding: 8px; background:none; color: #181818; font-size:20px; border: none; border-radius: 50%; cursor: pointer;"><i class="bi bi-paperclip"></i></button>
            <button id="send-message" style="outline: none; padding: 8px 8px; background: none; color: #6576ff; font-size:20px; border: none; cursor: pointer;"><i class="bi bi-send"></i></button>
        `;

        const scrollBtn = document.createElement("button");
        scrollBtn.id = "scroll-btn";
        scrollBtn.className = "scroll-btn";
        scrollBtn.innerHTML = `<i class="bi bi-chevron-down"></i>`;
        chatWidget.appendChild(scrollBtn);

        const style = document.createElement("style");
        style.textContent = `
            #scroll-btn {
                position: absolute;
                left: 50%;
                transform: translateX(-50%);
                bottom: 66px;
                color: ${widgetColor};
                border: none;
                background: transparent;
                width: 24px;
                height: 24px;
                display: none;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                font-size: 14px;
                transition: opacity 0.2s;
                z-index: 1001;
            }
            #scroll-btn:hover {
                opacity: 1;
            }
        `;
        document.head.appendChild(style);

        const chatMessages = document.getElementById("chat-messages");
        chatMessages.style.cssText = `
            max-height: 300px;
            overflow-y: auto;
            scrollbar-color: #6576ff #E8px;
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            flex-grow: 1;
        `;
        ;

        function updateScrollButton() {
            const isScrollable = chatMessages.scrollHeight > chatMessages.clientHeight;
            const isAtBottom = chatMessages.scrollTop + chatMessages.clientHeight >= chatMessages.scrollHeight - 1;
            scrollBtn.style.display = isScrollable ? "block" : "none";
            scrollBtn.innerHTML = isAtBottom ? `<i class="bi bi-chevron-up"></i>` : `<i class="bi bi-chevron-down"></i>`;
        }

        scrollBtn.addEventListener("click", () => {
            const isAtBottom = chatMessages.scrollTop + chatMessages.clientHeight >= chatMessages.scrollHeight - 1;
            chatMessages.scrollTo({
                top: isAtBottom ? 0 : chatMessages.scrollHeight,
                behavior: 'smooth'
            });
            updateScrollButton();
        });

        chatMessages.addEventListener("scroll", updateScrollButton);
        updateScrollButton();

        const messageInput = document.getElementById("chat-input");
        const sendButton = document.getElementById("send-message");
        const attachmentInput = document.getElementById("chat-attachment");
        const sendAttachmentButton = document.getElementById("send-attachment");

        sendAttachmentButton.addEventListener("click", () => {
            attachmentInput.click();
        });

        messageInput.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                sendButton.click();
            }
        });

        sendButton.addEventListener("click", () => {
            const message = messageInput.value.trim();
            if (message) {
                const messageData = {
                    sender_email: userData.email,
                    content: message,
                    sender_type: "user",
                    message_type: "text",
                    datetime: new Date().toISOString(),
                };
                if (ws && ws.readyState === WebSocket.OPEN) {
                    try {
                        ws.send(JSON.stringify(messageData));
                        chatMessages.innerHTML += `<div class="message user">${message}</div>`;
                        chatMessages.innerHTML += `<div class="typing-bubble"><span></span><span></span><span></span></div>`;
                        requestAnimationFrame(() => {
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        });
                        messageInput.value = "";
                    } catch (error) {
                        console.error("Error sending message:", error);
                        chatMessages.innerHTML += `<div class="message system">Error sending message: ${error.message}</div>`;
                        requestAnimationFrame(() => {
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        });
                    }
                } else {
                    chatMessages.innerHTML += `<div class="message system">Error: Unable to send message. Connection not established.</div>`;
                    requestAnimationFrame(() => {
                        chatMessages.scrollTop = chatMessages.scrollHeight;
                    });
                }
            }
        });

        attachmentInput.addEventListener("change", async (event) => {
            const file = event.target.files[0];
            if (file) {
                if (ws && ws.readyState === WebSocket.OPEN) {
                    try {
                        // Fetch ticketNumber from localStorage
                        const ticketNumber = localStorage.getItem('ticket_number');
                        if (!ticketNumber) {
                            throw new Error('No ticket number found. Please start a new chat.');
                        }

                        // Call uploadSupportFile to validate and generate filename
                        const response = await uploadSupportFile(file, ticketNumber);
                        const downloadUrl = `https://supportdesk.fskindia.com/support/serve-file/${response.filename}`;

                        // Send file metadata via WebSocket
                        const attachmentData = {
                            sender_email: userData.email,
                            sender_type: "user",
                            message_type: "file_upload",
                            filename: response.filename,
                            content: response.content, // Base64 for WebSocket
                            datetime: new Date().toISOString(),
                        };

                        ws.send(JSON.stringify(attachmentData));

                        // Display file as a downloadable link
                        chatMessages.innerHTML += `
                            <div class="message user">
                                <div class="attachment-file">
                                    <i class="bi bi-file-earmark"></i>
                                    <a href="${downloadUrl}" download="${response.filename}">${response.filename}</a>
                                </div>
                            </div>`;
                        chatMessages.innerHTML += `<div class="typing-bubble"><span></span><span></span><span></span></div>`;
                        requestAnimationFrame(() => {
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        });
                        attachmentInput.value = "";
                    } catch (error) {
                        console.error("Error uploading attachment:", error);
                        chatMessages.innerHTML += `<div class="message system">Error: ${error.message}</div>`;
                        requestAnimationFrame(() => {
                            chatMessages.scrollTop = chatMessages.scrollHeight;
                        });
                        attachmentInput.value = "";
                    }
                } else {
                    chatMessages.innerHTML += `<div class="message system">Error: Unable to send attachment. Connection not established.</div>`;
                    requestAnimationFrame(() => {
                        chatMessages.scrollTop = chatMessages.scrollHeight;
                    });
                    attachmentInput.value = "";
                }
            }
        });
    }

    window.initChatWidget = initializeBot;
})();