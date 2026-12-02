import { dataResponse } from "../../../lib/data-snapshots";
import { isDelayThreshold, isOrderSort, isOrderStatus } from "../../../lib/deliveries";
import { getManagementOrders, readManagementScope } from "../../../lib/management";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const scope = readManagementScope(params);
  const page = Number(params.get("page") ?? "1");
  const status = params.get("status") ?? "late";
  const sort = params.get("sort") ?? "recent";
  const minDelay = Number(params.get("minDelay") ?? "0");
  if (!scope || !Number.isSafeInteger(page) || page < 1 || !isOrderStatus(status)
    || !isOrderSort(sort) || !isDelayThreshold(minDelay)) {
    return Response.json({ error: "Confira o período, os filtros e a página dos pedidos." }, { status: 400 });
  }
  return dataResponse(() => getManagementOrders({ ...scope, status, sort, minDelay }, page));
}
