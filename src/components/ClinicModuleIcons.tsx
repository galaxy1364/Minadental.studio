import React from 'react';
import { ModuleId } from '../types/clinic';

interface ClinicModuleIconProps {
  moduleId: ModuleId;
  className?: string;
  strokeWidth?: number;
}

/**
 * Unified Dental & Clinical Iconography for MinaDental:
 * Shared across Bottom Dock, Curved Module Tiles, and Module Page Headers
 * so every section carries an unmistakable domain-authentic symbol.
 */
export const ClinicModuleIcon: React.FC<ClinicModuleIconProps> = ({
  moduleId,
  className = 'w-5 h-5',
  strokeWidth = 1.75,
}) => {
  const iconClass = `md-scalable-icon ${className}`;
  switch (moduleId) {
    case 'dashboard':
      // Clinic shield with tooth silhouette inside
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M12 2.5L4.5 5.6V11.4C4.5 16.3 7.7 20.5 12 21.8C16.3 20.5 19.5 16.3 19.5 11.4V5.6L12 2.5Z" />
          <path d="M9.1 9.4C9.1 8 10.2 7.2 11.2 7.8C11.7 8.1 12.3 8.1 12.8 7.8C13.8 7.2 14.9 8 14.9 9.4C14.9 11.2 14.1 13.7 13.4 15.1C13.1 15.7 12.6 15.7 12.4 15.1L12 13.8L11.6 15.1C11.4 15.7 10.9 15.7 10.6 15.1C9.9 13.7 9.1 11.2 9.1 9.4Z" />
        </svg>
      );

    case 'appointments':
      // Appointment calendar with live clock badge
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M8 2.8V5.5M16 2.8V5.5" />
          <path d="M3.5 9.5H19.5" />
          <path d="M12.5 20H6.2C4.7 20 3.5 18.8 3.5 17.3V7.2C3.5 5.7 4.7 4.5 6.2 4.5H16.8C18.3 4.5 19.5 5.7 19.5 7.2V11.2" />
          <circle cx="17.2" cy="17.2" r="4.2" />
          <path d="M17.2 15.2V17.3L18.6 18.2" />
        </svg>
      );

    case 'patients':
      // Patient clinical file + person emblem
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M14.5 3H6.8C5.3 3 4 4.3 4 5.8V18.2C4 19.7 5.3 21 6.8 21H17.2C18.7 21 20 19.7 20 18.2V8.5L14.5 3Z" />
          <path d="M14.5 3V8.5H20" />
          <circle cx="12" cy="11.6" r="2.2" />
          <path d="M8.5 17.4C9.2 15.8 10.5 15.2 12 15.2C13.5 15.2 14.8 15.8 15.5 17.4" />
        </svg>
      );

    case 'treatments':
      // Anatomically sculpted molar tooth with clinical restoration check
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M6.4 6.2C6.4 4.2 8.2 3 9.9 3.8C11 4.3 13 4.3 14.1 3.8C15.8 3 17.6 4.2 17.6 6.2C17.6 8.6 17.1 10.5 16.5 12.1C15.8 14.2 15.7 17.8 14.9 19.8C14.4 20.9 13.2 20.8 12.8 19.5L12.1 16.3C12 15.8 11.9 15.8 11.8 16.3L11.2 19.5C10.8 20.8 9.6 20.9 9.1 19.8C8.3 17.8 8.2 14.2 7.5 12.1C6.9 10.5 6.4 8.6 6.4 6.2Z" />
          <path d="M9.8 8.7L11.3 10.2L14.3 7.3" />
        </svg>
      );

    case 'lab':
      // Prosthetic dental crown + lab arch tray
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M6.8 9.2C6.8 6.4 8.9 4.5 10.6 5.6C11.4 6.1 12.6 6.1 13.4 5.6C15.1 4.5 17.2 6.4 17.2 9.2C17.2 11.6 16.1 14 15.1 15.8H8.9C7.9 14 6.8 11.6 6.8 9.2Z" />
          <path d="M4.5 18.8H19.5" />
          <path d="M7.5 15.8V18.8M16.5 15.8V18.8" />
          <path d="M10 10.5H14" />
        </svg>
      );

    case 'implant':
      // Titanium threaded implant fixture + abutment crown
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M7.8 7.5C7.8 5 9.6 3.3 12 3.3C14.4 3.3 16.2 5 16.2 7.5L15 10.2H9L7.8 7.5Z" />
          <path d="M9.2 10.2H14.8L13.7 19.4C13.5 20.5 12.8 21.2 12 21.2C11.2 21.2 10.5 20.5 10.3 19.4L9.2 10.2Z" />
          <path d="M9.1 13.2H14.9M9.5 16H14.5M10.1 18.6H13.9" />
        </svg>
      );

    case 'finance':
      // Check, installment & Toman wallet ledger
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <rect x="3" y="5.2" width="18" height="13.6" rx="3.2" />
          <path d="M3 9.5H21" />
          <path d="M14.5 14H17.5" />
          <circle cx="8" cy="14" r="1.4" />
        </svg>
      );

    case 'calendar':
      // Persian Jalali calendar sheet with month grid
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="16" rx="3" />
          <path d="M8 2.8V5.5M16 2.8V5.5M3.5 9.2H20.5" />
          <path d="M8 13H10M14 13H16M8 16.5H10M14 16.5H16" />
        </svg>
      );

    case 'reminders':
      // Active clinical reminder bell with alert indicator
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M18 8.5C18 5.2 15.3 2.8 12 2.8C8.7 2.8 6 5.2 6 8.5C6 14 3.5 16 3.5 16H20.5C20.5 16 18 14 18 8.5Z" />
          <path d="M10.2 19.2C10.6 20 11.3 20.5 12 20.5C12.7 20.5 13.4 20 13.8 19.2" />
          <circle cx="17.8" cy="5.2" r="2.2" fill="currentColor" />
        </svg>
      );

    case 'inventory':
      // Sterile dental material box + medical cross
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <rect x="3.5" y="7" width="17" height="13.5" rx="2.8" />
          <path d="M8.5 7V5.2C8.5 4.2 9.3 3.5 10.3 3.5H13.7C14.7 3.5 15.5 4.2 15.5 5.2V7" />
          <path d="M12 10.8V16.6M9.1 13.7H14.9" />
        </svg>
      );

    case 'messages':
      // Patient SMS communication bubble
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M20 11.5C20 15.6 16.4 18.8 12 18.8C10.7 18.8 9.5 18.5 8.4 18L4 19.5L5.2 15.8C4.4 14.5 4 13.1 4 11.5C4 7.4 7.6 4.2 12 4.2C16.4 4.2 20 7.4 20 11.5Z" />
          <path d="M8.5 11.5H15.5M8.5 8.8H12.5" />
        </svg>
      );

    case 'marketing':
      // Clinic campaign megaphone
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M4 11.5V14.2C4 15.1 4.7 15.8 5.6 15.8H8L16.8 19.5V5L8 8.8H5.6C4.7 8.8 4 9.5 4 10.4V11.5Z" />
          <path d="M8 15.8L9.6 20.2" />
          <path d="M19.5 9.5C20.5 10.8 20.5 13.5 19.5 14.8" />
        </svg>
      );

    case 'ai':
      // Clinical smart sparkle & tooth-core wave
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <path d="M12 3L14.1 8.8L20 11L14.1 13.2L12 19L9.9 13.2L4 11L9.9 8.8L12 3Z" />
          <circle cx="18.2" cy="5.2" r="1.4" />
          <circle cx="5.8" cy="18.2" r="1.2" />
        </svg>
      );

    case 'settings':
      // Clinic access & backup shield gear
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <circle cx="12" cy="12" r="3.1" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.74 0-1.25.4-1.51 1Z" />
        </svg>
      );

    case 'more':
    default:
      // 4 curved module tiles grid
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={iconClass} aria-hidden="true">
          <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
          <path d="M13.5 16C13.5 14.6 14.6 13.5 16 13.5H18.5C19.6 13.5 20.5 14.4 20.5 15.5V18.5C20.5 19.6 19.6 20.5 18.5 20.5H16C14.6 20.5 13.5 19.4 13.5 18V16Z" />
        </svg>
      );
  }
};
