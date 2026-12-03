'use client';

import React, { useState } from 'react';
import { FolderPlus, Plus, X } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { cn } from '@/lib/utils';
import {
  DEFAULT_CLIENT_SERVICES,
  DEFAULT_DOCUMENT_SUBFOLDERS,
} from '../constants';
import { createDriveClientAction, updateDriveClientAction } from '../actions/clients.actions';
import type { DriveClientDTO, DriveEmployeeOptionDTO } from '../types';

interface ClientFormModalProps {
  open: boolean;
  editingClient: DriveClientDTO | null;
  employees: DriveEmployeeOptionDTO[];
  onClose: () => void;
  onSaved: (client: DriveClientDTO, isEdit: boolean) => void;
  onError: (message: string) => void;
}

export function ClientFormModal({
  open,
  editingClient,
  employees,
  onClose,
  onSaved,
  onError,
}: ClientFormModalProps) {
  const isEdit = Boolean(editingClient);
  const [name, setName] = useState(editingClient?.name ?? '');
  const [code, setCode] = useState(editingClient?.code ?? '');
  const [contactPerson, setContactPerson] = useState(editingClient?.contactPerson ?? '');
  const [contactEmail, setContactEmail] = useState(editingClient?.contactEmail ?? '');
  const [phone, setPhone] = useState(editingClient?.phone ?? '');
  const [businessType, setBusinessType] = useState(editingClient?.businessType ?? '');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState<string>(
    editingClient?.assignedEmployeeId ?? ''
  );
  const [notes, setNotes] = useState(editingClient?.notes ?? '');

  // Configurable initial folder hierarchy (create only)
  const [templateMode, setTemplateMode] = useState<
    'STANDARD_SERVICES' | 'CUSTOM_FOLDERS' | 'BLANK'
  >('STANDARD_SERVICES');
  const [services, setServices] = useState<string[]>([DEFAULT_CLIENT_SERVICES[0]]);
  const [newServiceInput, setNewServiceInput] = useState('');
  const [subfolders, setSubfolders] = useState<string[]>([...DEFAULT_DOCUMENT_SUBFOLDERS]);
  const [newSubfolderInput, setNewSubfolderInput] = useState('');
  const [customPathsText, setCustomPathsText] = useState(
    'Advisory/Agreements\nTaxation/Returns'
  );
  const [submitting, setSubmitting] = useState(false);

  const handleAddService = () => {
    const val = newServiceInput.trim();
    if (!val || services.includes(val)) return;
    setServices((prev) => [...prev, val]);
    setNewServiceInput('');
  };

  const handleAddSubfolder = () => {
    const val = newSubfolderInput.trim();
    if (!val || subfolders.includes(val)) return;
    setSubfolders((prev) => [...prev, val]);
    setNewSubfolderInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    const res = isEdit && editingClient
      ? await updateDriveClientAction({
          clientId: editingClient.id,
          name: name.trim(),
          contactPerson: contactPerson.trim(),
          contactEmail: contactEmail.trim(),
          phone: phone.trim(),
          businessType: businessType.trim(),
          assignedEmployeeId: assignedEmployeeId || null,
          notes: notes.trim(),
        })
      : await createDriveClientAction({
          name: name.trim(),
          code: code.trim(),
          contactPerson: contactPerson.trim(),
          contactEmail: contactEmail.trim(),
          phone: phone.trim(),
          businessType: businessType.trim(),
          assignedEmployeeId: assignedEmployeeId || null,
          notes: notes.trim(),
          templateMode,
          services: templateMode === 'STANDARD_SERVICES' ? services : [],
          documentSubfolders: templateMode === 'STANDARD_SERVICES' ? subfolders : [],
          customPaths:
            templateMode === 'CUSTOM_FOLDERS'
              ? customPathsText
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean)
              : [],
        });

    setSubmitting(false);
    if (!res.ok) {
      onError(res.error);
      return;
    }

    onSaved(res.data.client, isEdit);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Client · ${editingClient?.name}` : 'Create Drive Client'}
      subtitle={
        isEdit
          ? 'Update client metadata, responsible employee, and contact records.'
          : 'Register a client and configure their initial folder hierarchy.'
      }
      maxWidth="640px"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-[10px] border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="drive-client-form"
            disabled={submitting}
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-medium text-white hover:bg-[#5249C9] disabled:opacity-60"
          >
            {submitting
              ? isEdit
                ? 'Saving...'
                : 'Creating Client...'
              : isEdit
              ? 'Save Changes'
              : 'Create Client'}
          </button>
        </>
      }
    >
      <form id="drive-client-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Client / Company Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Holdings Pvt Ltd"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Client Code *
            </label>
            <input
              type="text"
              required
              disabled={isEdit}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ACME-001"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 font-mono text-xs uppercase disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Contact Person
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Rohan Mehta"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Contact Email
            </label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="finance@acme.example"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Phone</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Business Type
            </label>
            <input
              type="text"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              placeholder="SaaS / Manufacturing / Healthcare"
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Assigned Relationship Manager
          </label>
          <select
            value={assignedEmployeeId}
            onChange={(e) => setAssignedEmployeeId(e.target.value)}
            className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="">Unassigned</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} · {emp.departmentName} ({emp.roleTitle})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Compliance requirements, retention rules, or account context..."
            className="w-full rounded-[10px] border border-slate-200 px-3 py-2 text-xs"
          />
        </div>

        {!isEdit && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <FolderPlus className="h-3.5 w-3.5 text-[#635BDB]" />
              Initial Folder Hierarchy (Configurable)
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'STANDARD_SERVICES', label: 'Standard Services' },
                { id: 'CUSTOM_FOLDERS', label: 'Custom Paths' },
                { id: 'BLANK', label: 'Blank Root Only' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setTemplateMode(
                      opt.id as 'STANDARD_SERVICES' | 'CUSTOM_FOLDERS' | 'BLANK'
                    )
                  }
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors',
                    templateMode === opt.id
                      ? 'border-[#635BDB] bg-indigo-50 text-[#5249C9]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {templateMode === 'STANDARD_SERVICES' && (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-slate-600">
                    Services for this client
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {services.map((svc) => (
                      <span
                        key={svc}
                        className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-[#5249C9]"
                      >
                        {svc}
                        {services.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setServices((p) => p.filter((x) => x !== svc))}
                            aria-label={`Remove service ${svc}`}
                            className="hover:text-rose-600"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={newServiceInput}
                      onChange={(e) => setNewServiceInput(e.target.value)}
                      placeholder="Add service (e.g. Audit, Payroll)"
                      className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddService}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  </div>
                </div>

                <div>
                  <span className="mb-1.5 block text-[11px] font-medium text-slate-600">
                    Subfolders inside Service/Documents/
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {subfolders.map((sub) => (
                      <span
                        key={sub}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-700"
                      >
                        {sub}
                        <button
                          type="button"
                          onClick={() => setSubfolders((p) => p.filter((x) => x !== sub))}
                          aria-label={`Remove subfolder ${sub}`}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={newSubfolderInput}
                      onChange={(e) => setNewSubfolderInput(e.target.value)}
                      placeholder="Add document subfolder"
                      className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddSubfolder}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  </div>
                </div>
              </div>
            )}

            {templateMode === 'CUSTOM_FOLDERS' && (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Custom folder paths (one relative path per line)
                </label>
                <textarea
                  rows={3}
                  value={customPathsText}
                  onChange={(e) => setCustomPathsText(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px]"
                />
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
