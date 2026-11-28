import React from 'react';
import logo from './icon.png';

export const SneakPeekLogoMark: React.FC<{
    size?: number;
    className?: string;
}> = ({ size = 18, className = '' }) => (
    <img src={logo} width={size} height={size} className={className} alt="" aria-hidden="true" draggable={false} />
);
