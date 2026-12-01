
"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Laptop, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

const ThemeSwitcher = () => {
  // 서버 렌더링과 hydration에서는 false, 이후 클라이언트에서는 true
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { theme, setTheme } = useTheme();

  if (!mounted) return null;

  const ICON_SIZE = 16;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="sm" />}
      >
        {theme === "light" ? (
          <Sun size={ICON_SIZE} className="text-muted-foreground" />
        ) : theme === "dark" ? (
          <Moon size={ICON_SIZE} className="text-muted-foreground" />
        ) : (
          <Laptop size={ICON_SIZE} className="text-muted-foreground" />
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={theme ?? "system"}
          onValueChange={setTheme}
        >
          <DropdownMenuRadioItem value="light">
            <Sun size={ICON_SIZE} />
            <span>Light</span>
          </DropdownMenuRadioItem>

          <DropdownMenuRadioItem value="dark">
            <Moon size={ICON_SIZE} />
            <span>Dark</span>
          </DropdownMenuRadioItem>

          <DropdownMenuRadioItem value="system">
            <Laptop size={ICON_SIZE} />
            <span>System</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export { ThemeSwitcher };
