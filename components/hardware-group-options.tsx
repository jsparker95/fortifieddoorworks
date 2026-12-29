import { hardwareGroupChoices } from "@/lib/hardware-group-id";

export function HardwareGroupOptions({ values, scopes, current }: { values: string[]; scopes: readonly string[]; current?: string }) {
  return hardwareGroupChoices(values, scopes, current).map(({ value, id, section }) => section
    ? <optgroup key={value} label={section}><option value={value}>{id}</option></optgroup>
    : <option key={value} value={value}>{id}</option>);
}
