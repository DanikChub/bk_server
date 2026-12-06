"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { nestBackend } from "./live-staff";
import "./compact-customer-create-dialog.css";

type CompactCustomerCreateInput = {
  shortName: string;
  longName: string;
  address: string;
  displayName: string;
  siteUrl: string;
  contractEmail: string;
  contractPhoneNumber: string;
  description: string;
  innNumber: string;
  kppNumber: string;
  commentNotes: string;
  adminEmailAddress: string;
  adminPassword: string;
};

const emptyCustomer: CompactCustomerCreateInput = {
  shortName: "",
  longName: "",
  address: "",
  displayName: "",
  siteUrl: "",
  contractEmail: "",
  contractPhoneNumber: "",
  description: "",
  innNumber: "",
  kppNumber: "",
  commentNotes: "",
  adminEmailAddress: "",
  adminPassword: "",
};

export function CompactCustomerCreateDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [customer, setCustomer] = useState(emptyCustomer);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
    if (!open && element?.open) element.close();
  }, [open]);

  if (!open) return null;

  function update(field: keyof CompactCustomerCreateInput, value: string) {
    setCustomer((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (
      !customer.shortName.trim() ||
      !customer.longName.trim() ||
      !customer.address.trim() ||
      !customer.displayName.trim()
    ) {
      setError(
        "Заполните короткое и полное название, адрес и отображаемое имя.",
      );
      return;
    }
    if (customer.adminEmailAddress.trim() === customer.adminPassword) {
      setError("Email и пароль не должны совпадать.");
      return;
    }

    setSaving(true);
    try {
      await nestBackend<void>("customers/compact-modal", "POST", {
        ...customer,
        shortName: customer.shortName.trim(),
        longName: customer.longName.trim(),
        address: customer.address.trim(),
        displayName: customer.displayName.trim(),
        adminEmailAddress: customer.adminEmailAddress.trim(),
      });
      setCustomer(emptyCustomer);
      onCreated();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Не удалось создать клиента.",
      );
    } finally {
      setSaving(false);
    }
  }

  const input = (
    field: keyof CompactCustomerCreateInput,
    label: string,
    options: { required?: boolean; type?: string; maxLength?: number } = {},
  ) => (
    <label className="compact-customer-field" key={field}>
      <span>
        {label}
        {options.required && <span aria-hidden="true"> *</span>}
      </span>
      <input
        autoComplete={
          field === "adminEmailAddress"
            ? "email"
            : field === "adminPassword"
              ? "new-password"
              : "off"
        }
        type={options.type ?? "text"}
        value={customer[field]}
        maxLength={options.maxLength}
        required={options.required}
        onChange={(event) => update(field, event.target.value)}
      />
    </label>
  );

  return (
    <dialog
      ref={dialog}
      className="compact-customer-dialog"
      aria-labelledby="compact-customer-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !saving) onClose();
      }}
    >
      <form
        className="compact-customer-form"
        onSubmit={(event) => void submit(event)}
      >
        <header className="compact-customer-header">
          <h2 id="compact-customer-title">Новый клиент</h2>
          <button
            type="button"
            className="compact-customer-close"
            aria-label="Закрыть"
            disabled={saving}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="compact-customer-body">
          <div className="compact-customer-grid">
            {input("shortName", "Короткое название", {
              required: true,
              maxLength: 1000,
            })}
            {input("innNumber", "Номер ИНН")}
            {input("kppNumber", "Номер КПП")}
            {input("siteUrl", "Ссылка сайта")}
            {input("contractEmail", "Контактный email")}
            {input("contractPhoneNumber", "Контактный телефон", {
              type: "tel",
            })}
            {input("longName", "Полное название", {
              required: true,
              maxLength: 2000,
            })}
            {input("address", "Адрес", { required: true, maxLength: 2000 })}
            {input("displayName", "Отображаемое имя", { required: true })}
            {input("commentNotes", "Заметки")}
            {input("adminEmailAddress", "Email администратора", {
              required: true,
              type: "email",
              maxLength: 256,
            })}
            {input("adminPassword", "Пароль администратора", {
              required: true,
              type: "password",
              maxLength: 128,
            })}
            <label className="compact-customer-field compact-customer-description">
              <span>Описание</span>
              <textarea
                value={customer.description}
                onChange={(event) => update("description", event.target.value)}
              />
            </label>
          </div>
          {error && (
            <p className="compact-customer-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="compact-customer-footer">
          <button
            type="button"
            className="secondary-button"
            disabled={saving}
            onClick={onClose}
          >
            Отмена
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            {saving ? "Сохраняем…" : "Сохранить"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
