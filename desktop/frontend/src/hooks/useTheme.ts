import { useCallback, useEffect, useState } from 'react'
import { applyThemeToDocument, readStoredTheme, type Theme } from '../../../../shared/ui/theme'

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readStoredTheme)

  useEffect(() => {
    applyThemeToDocument(theme)
  }, [theme])

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'light' ? 'dark' : 'light'))
  }, [])

  return { theme, toggleTheme } as const
}
