export function read(key: string) {
  try {
    return localStorage.getItem('mal2bgm:' + key)
  } catch {
    return null
  }
}
export function remember(key: string, value?: string) {
  try {
    if (value === undefined) localStorage.removeItem('mal2bgm:' + key)
    else localStorage.setItem('mal2bgm:' + key, value)
    return true
  } catch {
    return false
  }
}
