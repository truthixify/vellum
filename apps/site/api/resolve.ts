import { handleResolveRequest } from "../server/resolve.js";

export default {
  fetch(request: Request) {
    return handleResolveRequest(request);
  },
};
