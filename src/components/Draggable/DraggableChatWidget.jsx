import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';

const DraggableChatWidget = () => {
  const constraintsRef = useRef(null);
  const widgetContainerRef = useRef(null);

  useEffect(() => {
   
    if (window.initChatWidget) {
      window.initChatWidget({
        departments: "https://chatsupport.fskindia.com/agents/departments",
        support: "https://supportdesk.fskindia.com/support/initiate-support-request",
        verify: "https://chatsupport.fskindia.com/sites/verify?api_key=70Ohxq3TjJf5jmRHFIHrdzyb6gqJYkku",
        key: import.meta.env.VITE_API_KEY || "70Ohxq3TjJf5jmRHFIHrdzyb6gqJYkku",
        userDetails: {},
        color: "#6576ff", 
        logo: "/logo.png"
      });
    } else {
      console.error("initChatWidget not found. Ensure fskindia.js is loaded.");
    }

    const widgetContainer = widgetContainerRef.current;
    const chatContainer = document.getElementById('chat-container');
    if (chatContainer && widgetContainer) {
      widgetContainer.appendChild(chatContainer);
    }

    const constraintsElement = constraintsRef.current;
    if (constraintsElement) {
      const sidebarWidth = 200; 
      const headerHeight = 60; 
      constraintsElement.style.left = `${sidebarWidth}px`;
      constraintsElement.style.top = `${headerHeight}px`;
      constraintsElement.style.width = `calc(100vw - ${sidebarWidth + 20}px)`;
      constraintsElement.style.height = `calc(100vh - ${headerHeight + 20}px)`;
    }
  }, []);

  return (
    <motion.div
      ref={constraintsRef}
      style={{
        position: 'fixed',
        zIndex: 999,
        pointerEvents: 'none', 
      }}
    >
      <motion.div
        ref={widgetContainerRef}
        drag
        dragConstraints={constraintsRef}
        dragElastic={0.2}
        style={{
          position: 'absolute',
          bottom: '20px',
          right: '20px',
          zIndex: 1000,
          pointerEvents: 'auto', 
        }}
      />
    </motion.div>
  );
};

export default DraggableChatWidget;