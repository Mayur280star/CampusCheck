import React from 'react'
import { Moon, Sun } from 'lucide-react'

export function ThemeToggle({ theme, onToggle }) {
  const isDark = theme === 'dark'

  return (
    <button className="themeToggle" onClick={onToggle} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
      <span className={isDark ? 'themeToggleThumb themeToggleThumbDark' : 'themeToggleThumb'}>
        {isDark ? <Moon size={14} /> : <Sun size={14} />}
      </span>
    </button>
  )
}
