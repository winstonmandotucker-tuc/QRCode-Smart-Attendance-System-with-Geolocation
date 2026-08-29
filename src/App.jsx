import { RouterProvider } from "react-router-dom";
import AccessProvider from "./auth/AccessProvider";
import { createAppRouter } from "./appRouter";

/* eslint-disable react/prop-types */

const router = createAppRouter();

function App({ router: appRouter = router, client }) {
  return (
    <AccessProvider client={client}>
      <RouterProvider router={appRouter} />
    </AccessProvider>
  );
}

export default App;
