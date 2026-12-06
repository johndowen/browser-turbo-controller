import { createContext, type ReactNode, useContext } from "react";
import { Button } from "./components.js";
import { Icon, type IconName } from "./icons.js";

export interface AccountState {
  /** Name shown to the Rider when signed in, null when signed out. */
  readonly who: string | null;
  readonly open: () => void;
}

export const AccountContext = createContext<AccountState>({
  who: null,
  open: () => undefined,
});

export function HeaderAction({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: IconName;
  onClick: () => void;
}) {
  return (
    <Button
      compact
      className="screen-header__icon"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} />
    </Button>
  );
}

export function ScreenHeader({
  title,
  action,
}: {
  title: string;
  action?: ReactNode;
}) {
  const account = useContext(AccountContext);
  const label =
    account.who === null ? "Not signed in" : `Signed in as ${account.who}`;
  return (
    <header className="screen-header">
      <h2 className="screen-header__title">{title}</h2>
      {action}
      <Button
        compact
        className={`screen-header__icon screen-header__account${account.who === null ? "" : " screen-header__account--in"}`}
        aria-label={label}
        title={label}
        onClick={account.open}
      >
        <Icon name="user" />
      </Button>
    </header>
  );
}
