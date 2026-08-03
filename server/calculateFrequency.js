import { bustimesFetch } from './bustimesClient.js'
import { writeFileSync, readFileSync, existsSync } from 'fs'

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
 * Read existing frequency data from JSON file
 * Returns empty object if file doesn't exist or is invalid
 */
function readExistingData() {
  const outputFile = 'route_frequency.json'
  try {
    const content = readFileSync(outputFile, 'utf-8')
    return JSON.parse(content)
  } catch (err) {
    // File doesn't exist or invalid JSON - return empty object
    return {}
  }
}

/**
 * Write data to JSON file, preserving existing entries
 */
function saveFrequencyData(data) {
  const outputFile = 'route_frequency.json'
  const jsonContent = JSON.stringify(data, null, 2)
  writeFileSync(outputFile, jsonContent)
}

/**
 * Add a delay between requests to avoid rate limiting
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Process a single route number
 */
async function processRoute(routeNumber, existingData) {
  const route = String(routeNumber)
  console.log(`\n--- Processing route ${route} ---`)
  
  // Check if route already exists in the file
  if (existingData[route] !== undefined) {
    console.log(`Route ${route} already exists in the file with frequency ${existingData[route]} minutes`)
    console.log('Skipping...')
    return existingData
  }

  try {
    // Step 1: Search for services via proxy API
    const searchRes = await fetch(`${BUSTIMES_API_BASE}/services?search=${encodeURIComponent(route)}`)
    if (!searchRes.ok) {
      console.log(`Search failed for route ${route}: ${searchRes.status}`)
      return existingData
    }
    const searchData = await searchRes.json()
    
    if (!searchData.results || searchData.results.length === 0) {
      console.log(`No results found for route: ${route}`)
      return existingData
    }

    // Step 2: Filter to only region_id "L" (London region)
    const filteredResults = searchData.results.filter(r => r.region_id === 'L')
    
    if (filteredResults.length === 0) {
      console.log(`No London region results for route: ${route}`)
      return existingData
    }

    // Take the first matching result
    const service = filteredResults[0]
    const slug = service.slug
    const lineName = service.line_name
    
    console.log(`Found service: ${lineName} (${slug})`)

    // Step 3: Fetch the service page HTML
    console.log(`Fetching timetable page...`)
    const pageRes = await fetch(`https://bustimes.org/services/${encodeURIComponent(slug)}`)
    if (!pageRes.ok) {
      console.log(`Failed to fetch service page: ${pageRes.status}`)
      return existingData
    }
    const html = await pageRes.text()

    // Check if we got Cloudflare challenge page
    if (html.includes('Just a moment') || html.includes('cf_chl')) {
      console.log('ERROR: Cloudflare protection detected - skipping this route')
      console.log(`Service URL: https://bustimes.org/services/${slug}`)
      return existingData
    }

    // Step 4: Extract timetable times and calculate frequency
    const times = extractTimetableTimes(html)
    
    if (!times) {
      console.log('Could not extract timetable times from HTML')
      return existingData
    }

    console.log(`Extracted ${times.length} times from timetable`)

    const frequency = calculateFrequency(times)
    
    if (frequency === null) {
      console.log('Could not calculate frequency')
      return existingData
    }

    console.log(`Calculated average frequency: ${frequency} minutes`)

    // Step 5: Add new route to existing data
    existingData[lineName] = frequency
    saveFrequencyData(existingData)
    
    console.log(`✅ Added "${lineName}": ${frequency} minutes to route_frequency.json`)
    
    // Add a small delay to be nice to the server
    await delay(1000)

  } catch (err) {
    console.log(`Error processing route ${route}: ${err.message}`)
  }

  return existingData
}

/**
 * Process a range of route numbers
 */
async function processRouteRange(start, end) {
  console.log(`Processing routes from ${start} to ${end}`)
  console.log('=' .repeat(50))
  
  const existingData = readExistingData()
  let processedCount = 0
  let successCount = 0
  
  for (let i = start; i <= end; i++) {
    // Skip special cases:
    // - 700-999 are coaches/mobility services
    // - N routes are handled separately
    // - Also skip 600-699 (school services) if you want, but we'll include them as per your range
    
    // Skip 700-999 (coaches and mobility services)
    if (i >= 700 && i <= 999) {
      console.log(`Skipping route ${i} (coach/mobility range)`)
      continue
    }
    
    processedCount++
    const result = await processRoute(i, existingData)
    
    // Check if this route was successfully added
    // We need to compare with the previous state to detect changes
    if (Object.keys(result).length > Object.keys(existingData).length) {
      successCount++
      // Update existingData to include the new route
      Object.assign(existingData, result)
    }
    
    // Add a delay between requests to avoid rate limiting
    if (i < end) {
      await delay(500)
    }
  }
  
  console.log('\n' + '=' .repeat(50))
  console.log(`📊 Summary: Processed ${processedCount} routes, added ${successCount} new routes`)
  console.log(`📁 Total routes in file: ${Object.keys(existingData).length}`)
}

/**
 * Main function with improved error handling
 */
async function main() {
  // Default range: 1-699 (standard bus routes)
  // Excludes 700-999 (coaches/mobility)
  // Excludes N-prefixed night routes (handled separately)
  const start = 1
  const end = 699
  
  console.log('🚌 London Bus Route Frequency Scanner')
  console.log('=' .repeat(50))
  console.log(`Scanning routes ${start}-${end} (excluding 700-999)`)
  console.log(`Starting at: ${new Date().toLocaleString()}`)
  console.log('=' .repeat(50))
  
  try {
    await processRouteRange(start, end)
    console.log(`\n✅ Scan complete at: ${new Date().toLocaleString()}`)
    process.exit(0)
  } catch (err) {
    console.error('Fatal error:', err.message)
    process.exit(1)
  }
}

// Run the script
main()