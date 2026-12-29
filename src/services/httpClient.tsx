'use client'

import axios from 'axios'
import { serviceURL } from '@/appSettings'

// ApiService snapshots Authorization before dispatch. A later interceptor
// must never replace it with a different tab's or account's credential.
export const httpClient = axios.create({
  baseURL: serviceURL[0] + '/api/',
  timeout: 10000,
})
