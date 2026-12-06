"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PortalState, usePortal } from "@/entities/client-portal/model/portal-provider";
import type { PortalAttachment } from "@/entities/client-portal/model/types";
import { AttachmentList, AttachmentPicker, PortalIcon, PortalTicketLayout, PortalTitle } from "./portal-common";
import { PortalLink, usePortalHref } from "@/shared/lib/client-design";
import { PortalDialog } from "./portal-dialog";
import { RichTextEditor } from "@/views/backend/ui/rich-text-editor";

const MAX_FILES = 30;
const MAX_TOTAL_FILE_BYTES = 50 * 1024 * 1024;
export function ClientQuestionPage({ renewal = false }: { renewal?: boolean }) {
  const { data } = usePortal(); const params = useSearchParams(); const draft = data?.tickets.find(t => t.id === params.get("id") && t.status === "Черновик");
  return <PortalState><QuestionForm key={`${params.get("id") ?? "new"}:${params.get("state") ?? ""}`} draft={renewal ? undefined : draft} renewalPage={renewal} /></PortalState>;
}
function QuestionForm({ draft, renewalPage }: { draft?: import("@/entities/client-portal/model/types").PortalTicket; renewalPage: boolean }) {
  const { data, repository, reload } = usePortal(); const params = useSearchParams(); const router = useRouter(); const href = usePortalHref();
  const renewal = renewalPage || params.get("state") === "renewal"; const activeContracts = data?.ticketContracts ?? []; const draftContractId = data?.ticketEditContractId ?? ""; const inactive = !renewal && (draft ? data?.draftContractsExpired === true : params.get("state") === "inactive" || !data?.profile.organization.active || activeContracts.length === 0);
  const [restricted, setRestricted] = useState(inactive); const [subject, setSubject] = useState(draft?.subject ?? (renewal ? "Продление договора" : "")); const [description, setDescription] = useState(draft?.description ?? (renewal ? "Добрый день!\nПрошу связаться со мной по вопросу продления договора." : ""));
  const defaultTypeId = draft?.ticketTypeId ?? data?.ticketTypes[0]?.id ?? "";
  const initialContractId = draft ? draftContractId : activeContracts[0]?.id ?? "";
  const [ticketTypeId, setTicketTypeId] = useState(defaultTypeId); const [ticketSectionId, setTicketSectionId] = useState(draft?.ticketSectionId ?? ""); const [contractId, setContractId] = useState(initialContractId);
  const [files, setFiles] = useState<File[]>([]); const [existing] = useState<PortalAttachment[]>(draft?.attachments ?? []); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [rules, setRules] = useState(false); const [cancel, setCancel] = useState(false);
  function addFiles(next: File[]) {
    if (next.length > MAX_FILES) { setError(`Можно прикрепить не более ${MAX_FILES} файлов.`); return; }
    const total = [...existing, ...next].reduce((size, file) => size + file.size, 0);
    if (total > MAX_TOTAL_FILE_BYTES) { setError("Суммарный размер файлов превышает 50 МБ. Выберите файлы меньшего размера."); return; }
    setError(""); setFiles(next);
  }
  async function save(asDraft: boolean) {
    if (inactive) { setRestricted(true); return; }
    if (!asDraft && !description.replace(/<[^>]*>/g, "").trim()) { setError("Заполните текст вопроса."); return; }
    setBusy(true); setError("");
    try {
      if (renewal && !asDraft) { const contract = data?.contracts.find(c => c.id === params.get("id")) ?? data?.contracts[0]; if (!contract) throw new Error("Договор для продления не найден."); await repository.requestRenewal(contract.id, description, files); await reload(); router.push(href("/client/tickets")); }
      else { const ticket = await repository.saveQuestion({ id: draft?.id, subject, description, ticketTypeId, ticketSectionId: ticketSectionId || null, contractId: contractId || null, draft: asDraft, files, existingAttachments: existing }); await reload(); router.push(href(asDraft && !draft ? "/client/tickets?tab=drafts" : `/client/tickets?created=${encodeURIComponent(ticket.id)}`)); }
    }
    catch (e) { setError(e instanceof Error ? e.message : "Не удалось сохранить заявку."); } finally { setBusy(false); }
  }
  return <PortalTicketLayout><form className="portal-question" onSubmit={e => { e.preventDefault(); void save(false); }}>
    <PortalTitle actions={!draft && !renewal && <button type="button" className="secondary-button" disabled={busy} onClick={() => save(true)}><PortalIcon file="ecc64.svg" />Сохранить как черновик</button>}>{draft ? "Продолжить черновик" : renewal ? "Продление договора" : "Создание заявки"}</PortalTitle>
    {!renewal && <div className="portal-question-options">
      <label>Тип заявки<select aria-label="Тип заявки" value={ticketTypeId} onChange={e => setTicketTypeId(e.target.value)}><option value="" disabled>Выберите тип</option>{data?.ticketTypes.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
      <label>Раздел<select aria-label="Раздел заявки" value={ticketSectionId} onChange={e => setTicketSectionId(e.target.value)}><option value="">Не выбрано</option>{data?.ticketSections.map(section => <option key={section.id} value={section.id}>{section.name}</option>)}</select></label>
      {!draft && <label>Договор<select aria-label="Договор заявки" value={contractId} onChange={e => setContractId(e.target.value)}><option value="" disabled>Выберите действующий договор</option>{activeContracts.map(contract => <option key={contract.id} value={contract.id}>{contract.number} (от {new Date(contract.startsAt).toLocaleDateString("ru-RU")} до {new Date(contract.endsAt).toLocaleDateString("ru-RU")}), пакеты услуг ({contract.packages?.join(", ") ?? ""})</option>)}</select></label>}
    </div>}
    <div className="portal-question-subject"><label htmlFor="question-subject">Тема:</label><div><input id="question-subject" required maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} /><p>Возможно, ответ на ваш вопрос уже содержится в библиотеке консультаций. Предлагаем вам воспользоваться готовым решением, чтобы не дожидаться ответа специалиста. <PortalLink href="/client/library">Перейти в Библиотеку консультаций</PortalLink></p></div></div>
    <RichTextEditor key={draft?.id ?? "new-question"} initialValue={description} onChange={setDescription} ariaLabel="Текст вопроса" placeholder="Добрый день! Опишите ваш вопрос…" />
    <div className="portal-question-rules"><button type="button" onClick={() => setRules(true)}>Правила работы Правового Консалтинга</button></div>
    <AttachmentList attachments={existing} files={files} onRemove={i => setFiles(files.filter((_, index) => index !== i))} />
    {error && <p role="alert" className="portal-error">{error}</p>}<footer className="portal-question-actions"><button className="primary-button" disabled={busy}><PortalIcon file="a574f.svg" />{busy ? "Сохранение…" : draft ? "Отправить заявку" : renewal ? "Отправить запрос" : "Отправить"}</button><button type="button" className="secondary-button" onClick={() => subject || description || files.length ? setCancel(true) : router.push(href("/client/tickets"))}><PortalIcon file="d1627.svg" />Отмена</button>{!draft && !renewal && <button type="button" className="secondary-button" disabled={busy} onClick={() => save(true)}><PortalIcon file="c42fb.svg" />Сохранить как черновик</button>}<AttachmentPicker files={files} onChange={addFiles} /></footer>
  </form><PortalDialog open={restricted} title="ВНИМАНИЕ!" className="portal-inactive-dialog" headerIcon="/design/client/65c47.svg" closeIcon="/design/client/91e78.svg" onClose={() => setRestricted(false)}><div className="portal-inactive-body"><p><strong>Доступ в Личный Кабинет ограничен</strong><br />в связи с истечением срока действия договора.</p><p>Мы будем очень рады, если Вы вернетесь!</p><PortalLink className="primary-button" href="/client/renewal">Отправить заявку на продление договора</PortalLink></div></PortalDialog><PortalDialog open={rules} title="Правила сервиса" onClose={() => setRules(false)}><div className="portal-dialog-body" /><footer className="portal-dialog-footer"><button type="button" className="primary-button" onClick={() => setRules(false)}>Сохранить</button><button type="button" className="secondary-button" onClick={() => setRules(false)}>Отмена</button></footer></PortalDialog><PortalDialog open={cancel} title="Отменить создание заявки?" onClose={() => setCancel(false)}><div className="portal-dialog-body"><p>Несохранённые изменения будут потеряны. Вы можете сохранить заявку как черновик.</p><div className="portal-buttons"><button type="button" className="secondary-button" onClick={() => setCancel(false)}>Продолжить редактирование</button><PortalLink href="/client/tickets" className="primary-button">Отменить создание</PortalLink></div></div></PortalDialog></PortalTicketLayout>;
}
