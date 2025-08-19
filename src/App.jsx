import DraggableChatWidget from "./components/Draggable/DraggableChatWidget";
import Router from "./internalRoute/Index";
import { useEffect, useState } from 'react';

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  useEffect(() => {
    const token = localStorage.getItem('accessToken');
    const userId = localStorage.getItem('userId');
    console.log('App - localStorage:', { userId, token });

    // Redirect to login if no token or invalid userId and not on auth pages
    if (
      (!token || !userId || userId === 'unknown' || isNaN(parseInt(userId, 10))) &&
      !['/auth-login', '/auth-register', '/auth-reset'].includes(window.location.pathname)
    ) {
      console.warn('Invalid session detected, redirecting to login');
      window.location.href = '/auth-login';
    }

    if (
      token &&
      userId &&
      userId !== 'unknown' &&
      !isNaN(parseInt(userId, 10)) &&
      !['/auth-login', '/auth-register', '/auth-reset'].includes(window.location.pathname)
    ) {
      console.log('User is authenticated, enabling chat widget');
      setIsAuthenticated(true);
    } else {
      console.log('Chat widget not initialized: user not authenticated or on auth page');
      setIsAuthenticated(false);
    }
  }, []);

  return (
    <div>
      <Router />
      {isAuthenticated && <DraggableChatWidget/>}
    </div>
  );
};

export default App;