import React from 'react'

// Also rendered by the public page generator before i18n and React start.
export default function RouteProgress({ label }: { label: string }) {
  return <div className="cv-route-loading" role="status" aria-label={label}>
    <progress aria-label={label} />
  </div>
}
