import { configure } from '@testing-library/react'

// `bun run test:strict` runs every test as React's StrictMode would in development.
if (process.env.REACT_STRICT) configure({ reactStrictMode: true })
