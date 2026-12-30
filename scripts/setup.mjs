import { setupSQL } from '../server/seed.mjs'
import { writeFileSync, readFileSync } from 'node:fs'
writeFileSync('server/setup.sql', setupSQL() + '\n' + readFileSync('server/order.sql', 'utf-8'))
