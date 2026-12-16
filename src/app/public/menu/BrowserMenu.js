'use client';

import dynamic from 'next/dynamic';

const BrowserMenu = dynamic(() => import('../../../components/MenuClient'), { ssr: false });
export default BrowserMenu;
