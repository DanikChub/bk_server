export interface TicketRightMenuSubmission {
  eventTitle: string;
  eventDate: string;
  tenantId: string | null;
  statusId: string;
  sectionId: string | null;
  specialistId: string | null;
  typeId: string;
  constraintTypeId: string;
  constraintValue: number;
}

export interface TicketRightMenuPermissions {
  createEvent: boolean;
  editTicket: boolean;
  assignSpecialist: boolean;
}

type Request = (
  path: string,
  method: string,
  body: unknown,
) => Promise<unknown>;

export async function createTicketMenuEvent(
  ticketId: string,
  input: Pick<TicketRightMenuSubmission, "eventTitle" | "eventDate" | "tenantId">,
  request: Request,
) {
  await request("events", "POST", {
    title: input.eventTitle,
    description: input.eventTitle,
    type: 0,
    date: input.eventDate,
    ticketId,
    tenantId: input.tenantId,
  });
}

export async function saveTicketRightMenu(
  ticketId: string,
  input: TicketRightMenuSubmission,
  request: Request,
  onEventCreated: () => void = () => {},
  permissions: TicketRightMenuPermissions = {
    createEvent: true,
    editTicket: true,
    assignSpecialist: true,
  },
) {
  if (input.eventTitle && permissions.createEvent) {
    await createTicketMenuEvent(ticketId, input, request);
    onEventCreated();
  }
  if (permissions.editTicket) {
    await request(`tickets/${ticketId}/status`, "POST", {
      statusId: input.statusId,
    });
    await request(`tickets/${ticketId}/section`, "POST", {
      sectionId: input.sectionId,
    });
  }
  if (permissions.assignSpecialist) {
    await request(`tickets/${ticketId}/assign`, "POST", {
      specialistId: input.specialistId,
    });
  }
  if (permissions.editTicket) {
    await request(`tickets/${ticketId}/type`, "POST", { typeId: input.typeId });
    await request(`tickets/${ticketId}/constraint`, "POST", {
      constraintTypeId: input.constraintTypeId,
      value: input.constraintValue,
    });
  }
}
