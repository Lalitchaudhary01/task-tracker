'use client';

import React from 'react';
import {
  Briefcase,
  Code2,
  CreditCard,
  Database,
  FileText,
  Folder,
  Globe,
  KeyRound,
  Landmark,
  Lock,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  UserCheck,
  Wifi,
} from 'lucide-react';
import type { VaultIconName, VaultItemType } from '../types';

export function VaultIcon({
  icon,
  className = 'h-4 w-4',
}: {
  icon: VaultIconName | string;
  className?: string;
}) {
  switch (icon) {
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'landmark':
      return <Landmark className={className} />;
    case 'folder':
      return <Folder className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'server':
      return <Server className={className} />;
    case 'lock':
      return <Lock className={className} />;
    case 'shield':
    default:
      return <ShieldCheck className={className} />;
  }
}

export function ItemTypeIcon({
  type,
  className = 'h-4 w-4',
}: {
  type: VaultItemType;
  className?: string;
}) {
  switch (type) {
    case 'note':
      return <FileText className={className} />;
    case 'card':
      return <CreditCard className={className} />;
    case 'identity':
      return <UserCheck className={className} />;
    case 'api_key':
      return <Code2 className={className} />;
    case 'ssh_key':
      return <Terminal className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'wifi':
      return <Wifi className={className} />;
    case 'custom':
      return <SlidersHorizontal className={className} />;
    case 'login':
    default:
      return <KeyRound className={className} />;
  }
}
