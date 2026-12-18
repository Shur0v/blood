import { NextRequest } from 'next/server'
import {review} from '@/src/connected/incidents'
export function GET(req:NextRequest){return review(req)}
export function PATCH(req:NextRequest){return review(req,req.nextUrl.searchParams.get('id')||'')}
