import { type ComponentProps, useEffect, useState } from "react";
import { useAccountFitness } from "./accountFitness.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { FitnessView } from "./FitnessView.js";

export function AccountFitness(props: ComponentProps<typeof FitnessView>) {
  const [token, setToken] = useState<(() => Promise<string | null>) | null>(
    null,
  );
  useEffect(() => {
    if (!accountEnabled()) return;
    void loadAuth()
      .then((a) => {
        if (a.user() !== null) setToken(() => () => a.token());
      })
      .catch(() => {});
  }, []);
  const days = useAccountFitness(token, props.refreshKey);
  return <FitnessView {...props} accountDays={days} />;
}
