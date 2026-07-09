import React from 'react'
import { AuthAccessCard } from '../components/auth/AuthAccessCard'

export function LoginPage(props) {
  return <AuthAccessCard {...props} mode="login" />
}
