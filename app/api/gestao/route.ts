import { dataResponse } from "../../../lib/data-snapshots";
import { DEFAULT_MINIMUM_ROUTE_VOLUME, getManagementSummary, readManagementScope } from "../../../lib/management";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const scope = readManagementScope(params);
  const minVolume = Number(params.get("minVolume") ?? DEFAULT_MINIMUM_ROUTE_VOLUME);
  if (!scope || !Number.isSafeInteger(minVolume) || minVolume < 0) {
    return Response.json({ error: "Confira as datas da compra, as UFs e o volume mínimo." }, { status: 400 });
  }
  return dataResponse(() => getManagementSummary(scope, minVolume));
}
