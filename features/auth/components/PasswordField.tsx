'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PasswordFieldProps {
  id: string;
  name: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete?: string;
  minLength?: number;
  required?: boolean;
  enterKeyHint?: React.HTMLAttributes<HTMLInputElement>['enterKeyHint'];
  placeholder?: string;
  inputClassName?: string;
}

export function PasswordField({
  id,
  name,
  label = 'Password',
  value,
  onChange,
  autoComplete = 'current-password',
  minLength,
  required = true,
  enterKeyHint = 'done',
  placeholder = 'Enter password',
  inputClassName,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium text-slate-700 mb-1.5"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          minLength={minLength}
          enterKeyHint={enterKeyHint}
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cn(
            'h-10 w-full rounded-[10px] border border-slate-200 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#635BDB] focus:outline-none focus:ring-2 focus:ring-[#635BDB]/15',
            inputClassName
          )}
        />
        <button
          type="button"
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}
