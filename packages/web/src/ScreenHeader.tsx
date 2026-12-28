import { createContext, type ReactNode, useContext } from "react";
import { Button } from "./components.js";
import { Icon, type IconName } from "./icons.js";

export interface AccountState {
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
  account = true,
}: {
  title: string;
  action?: ReactNode;
  account?: boolean;
}) {
  const who = useContext(AccountContext);
  const label = who.who === null ? "Signed out" : `Signed in as ${who.who}`;
  return (
    <header className="screen-header">
      <h2 className="screen-header__title">{title}</h2>
      {action}
      {account ? (
        <Button
          compact
          className={`screen-header__icon screen-header__account${who.who === null ? "" : " screen-header__account--in"}`}
          aria-label={label}
          title={label}
          onClick={who.open}
        >
          <Icon name="user" />
        </Button>
      ) : null}
    </header>
  );
}
