import { bustimesFetch } from './bustimesClient.js'
import { writeFileSync } from 'fs'

const BUSTIMES_API_BASE = 'http://localhost:3001/api/bustimes'

/**
 * Calculate frequency from timetable times (in HH:MM format)
 * Returns average frequency in minutes
 */
function calculateFrequency(times) {
  if (times.length < 2) return null

  const parseTime = (timeStr) => {
    // Handle times like "00:05⁺¹" (next day)
    const cleanTime = timeStr.replace(/⁺\d/, '')
    const [hours, minutes] = cleanTime.split(':').map(Number)
    return hours * 60 + minutes
  }

  const diffs = []
  for (let i = 1; i < times.length; i++) {
    let t1 = parseTime(times[i - 1])
    let t2 = parseTime(times[i])
    
    // Handle midnight crossing (if t2 < t1, it's next day)
    if (t2 < t1) {
      t2 += 24 * 60
    }
    
    const diff = t2 - t1
    if (diff > 0 && diff <= 120) { // Only consider reasonable gaps (up to 2 hours)
      diffs.push(diff)
    }
  }

  if (diffs.length === 0) return null
  
  const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length
  return Math.round(avg)
}

/**
 * Extract timetable times from HTML
 * Parses the first row of the timetable table
 */
function extractTimetableTimes(html) {
  // Find the first timetable row with stop name and times
  const rowMatch = html.match(/<tr>\s*<th class="stop-name"[^>]*>[\s\S]*?<\/th>([\s\S]*?)<\/tr>/)
  if (!rowMatch) return null

  const rowContent = rowMatch[1]
  
  // Extract all <td> contents (times)
  const timeMatches = rowContent.match(/<td>([^<]+)<\/td>/g)
  if (!timeMatches || timeMatches.length < 2) return null

  const times = timeMatches.map(td => {
    const match = td.match(/<td>([^<]+)<\/td>/)
    return match ? match[1].trim() : null
  }).filter(t => t !== null)

  return times
}

/**
 * Main function to calculate route frequency
 * 
 * Note: This script requires the server to be running on port 3001.
 * Start it with: node server/index.js
 * 
 * IMPORTANT: bustimes.org uses Cloudflare protection on HTML pages.
 * To scrape timetables, you may need to:
 * 1. Use a headless browser (Puppeteer/Playwright)
 * 2. Or manually access the site to get past Cloudflare challenges
 */
async function calculateRouteFrequency(route) {
  console.log(`Searching for route: ${route}`)
  
  // Step 1: Search for services via proxy API
  const searchRes = await fetch(`${BUSTIMES_API_BASE}/services?search=${encodeURIComponent(route)}`)
  if (!searchRes.ok) {
    throw new Error(`Failed to search services: ${searchRes.status}`)
  }
  const searchData = await searchRes.json()
  
  if (!searchData.results || searchData.results.length === 0) {
    console.error(`No results found for route: ${route}`)
    return null
  }

  // Step 2: Filter to only region_id "L" (London region)
  const filteredResults = searchData.results.filter(r => r.region_id === 'L')
  
  if (filteredResults.length === 0) {
    console.error(`No results with region_id "L" found for route: ${route}`)
    return null
  }

  // Take the first matching result
  const service = filteredResults[0]
  const slug = service.slug
  const lineName = service.line_name
  const serviceId = service.id
  
  console.log(`Found service: ${lineName} (${slug}, ID: ${serviceId})`)

  // Step 3: Fetch the service page HTML via proxy API
  console.log(`Fetching timetable page...`)
  const pageRes = await fetch(`${BUSTIMES_API_BASE}/service-page?slug=${encodeURIComponent(slug)}`)
  if (!pageRes.ok) {
    const errorText = await pageRes.text()
    throw new Error(`Failed to fetch service page: ${pageRes.status} - ${errorText}`)
  }
  const html = await pageRes.text()

  // Check if we got Cloudflare challenge page
  if (html.includes('Just a moment') || html.includes('cf_chl')) {
    console.error('ERROR: bustimes.org is blocking requests with Cloudflare protection.')
    console.error('The timetable HTML cannot be scraped directly.')
    console.error('')
    console.error('Solutions:')
    console.error('1. Use a headless browser like Puppeteer or Playwright')
    console.error('2. Access the site manually in a browser first to pass the challenge')
    console.error('3. Check if bustimes.org offers a timetable API endpoint')
    console.error('')
    console.error(`Service URL: https://bustimes.org/services/${slug}`)
    return null
  }

  // Step 4: Extract timetable times and calculate frequency
  const times = extractTimetableTimes(html)
  
  if (!times) {
    console.error('Could not extract timetable times from HTML')
    console.error('HTML structure may have changed or timetable not found')
    return null
  }

  console.log(`Extracted ${times.length} times from timetable`)
  console.log(`First few times: ${times.slice(0, 5).join(', ')}`)

  const frequency = calculateFrequency(times)
  
  if (frequency === null) {
    console.error('Could not calculate frequency')
    return null
  }

  console.log(`Calculated average frequency: ${frequency} minutes`)

  // Step 5: Log to JSON file
  const result = { [lineName]: frequency }
  const jsonContent = JSON.stringify(result, null, 2)
  
  const outputFile = 'route_frequency.json'
  writeFileSync(outputFile, jsonContent)
  console.log(`Result written to ${outputFile}: ${jsonContent}`)

  return result
}

// Run with command line argument or default
const route = process.argv[2] || 'B14'
calculateRouteFrequency(route)
  .then(result => {
    if (result) {
      console.log('Success!')
      process.exit(0)
    } else {
      console.log('Failed to calculate frequency')
      process.exit(1)
    }
  })
  .catch(err => {
    console.error('Error:', err.message)
    process.exit(1)
  })
