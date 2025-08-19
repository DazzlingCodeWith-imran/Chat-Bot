const menu = [
  {
    icon: 'bi bi-speedometer2',
    text: 'Dashboard',
    link: '/',
    badge: 'new',
  },
  {
    icon: 'bi bi-chat',
    text: 'Chat Management',
    subMenu: [
      // {
      //   icon: 'bi bi-messages',
      //   text: 'Recent Chats',
      //   link: '/recent-chats',
      // },
      {
        icon: 'bi bi-chat-bubble',
        text: ' Messages',
        link: '/messages', // Dynamic :userId in component
      },
      {
        icon: 'bi bi-headset',
        text: 'Support Chat',
        link: '/support-chat', // New for Tech Support API
      },
    ],
  },
  {
    icon: 'bi bi-briefcase',
    text: 'Department Setup',
    subMenu: [
      {
        icon: 'bi bi-plus-circle',
        text: 'Create Department',
        link: '/create-department',
      },
      {
        icon: 'bi bi-building',
        text: 'Department List',
        link: '/list-departments',
      },
      {
        icon: 'bi bi-person-workspace',
        text: 'Agent Dashboard',
        link: '/agent-dashboard', // New for Tech Support API
      },
    ],
  },
  {
    icon: 'bi bi-person',
    text: 'User Administration',
    subMenu: [
      {
        icon: 'bi bi-person-plus',
        text: 'Create User',
        link: '/create-user',
      },
      {
        icon: 'bi bi-person-lines-fill',
        text: 'All Users',
        link: '/list-users',
      },
      {
        icon: 'bi bi-person-check',
        text: 'Active Users',
        link: '/active-users',
      },
      // {
      //   icon: 'bi bi-person-gear',
      //   text: 'Managers',
      //   link: '/managers',
      // },
      {
        icon: 'bi bi-search',
        text: 'Search Users',
        link: '/search-users',
      },
      // {
      //   icon: 'bi bi-person-star',
      //   text: 'Manage Agent Details',
      //   link: '/agent-details',
      // },
    ],
  },
  {
    icon: 'bi bi-globe',
    text: 'Sites',
    subMenu: [
      { icon: 'bi bi-plus-circle', text: 'Create Site', link: '/sites/create' },
      { icon: 'bi bi-list', text: 'Site List', link: '/sites/list' },
    ],
  },
  {
    icon: 'bi bi-shield',
    text: 'User Roles',
    subMenu: [
      {
        icon: 'bi bi-plus-circle',
        text: 'Create Role',
        link: '/roles/create',
      },
      {
        icon: 'bi bi-list',
        text: 'Role List',
        link: '/roles/list',
      },
    ],
  },
  {
    icon: 'bi bi-people',
    text: 'Group Management',
    subMenu: [
      {
        icon: 'bi bi-plus',
        text: 'Create Group',
        link: '/groups/create',
      },
      {
        icon: 'bi bi-list',
        text: 'List Groups',
        link: '/groups',
      },
      // {
      //   icon: 'bi bi-file-earmark',
      //   text: 'Group Files',
      //   link: '/groups/:groupId/files',
      // },
    ],
  },
  {
    icon: 'bi bi-graph-up',
    text: 'Performance Analytics',
    subMenu: [
      {
        icon: 'bi bi-bar-chart',
        text: 'Chat Analytics',
        link: '/chat-analytics',
      },
      {
        icon: 'bi bi-person-workspace',
        text: 'Agent Metrics',
        link: '/agent-performance',
      },
      {
        icon: 'bi bi-clock',
        text: 'Response Times',
        link: '/response-times',
      },
      {
        icon: 'bi bi-file-text',
        text: 'Daily Reports',
        link: '/daily-reports',
      },
    ],
  },
  {
    icon: 'bi bi-gear',
    text: 'System Configuration',
    subMenu: [

      {
        icon: 'bi bi-lightning',
        text: 'Shortcuts',
        link: '/shortcuts', 
      },
    ],
  },
  {
    icon: 'bi bi-info-circle',
    text: 'Support Resources',
    subMenu: [
      {
        icon: 'bi bi-file-text',
        text: 'Documentation',
        link: '/docs',
      },
      {
        icon: 'bi bi-headset',
        text: 'Help Desk',
        link: '/contact-support',
      },
      {
        icon: 'bi bi-info',
        text: 'About System',
        link: '/about',
      },
    ],
  },
];

export default menu;