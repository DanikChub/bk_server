import { z } from "zod";

export const authenticatorCodeSchema = z
  .string()
  .regex(/^(?:\d{6}|[23456789BCDFGHJKMNPQRTVWXY]{5}-[23456789BCDFGHJKMNPQRTVWXY]{5})$/);
