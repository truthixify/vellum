import { handleExploreRequest } from "../server/explore.js";

export default {
  fetch(request: Request) {
    return handleExploreRequest(request);
  },
};
