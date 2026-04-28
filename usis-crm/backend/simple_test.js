// Simple test of the API endpoints
async function testWillBidFilter() {
  try {
    // Login first
    const authResponse = await fetch('http://localhost:3001/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' })
    });
    
    const authData = await authResponse.json();
    const token = authData.data.token;
    console.log('✅ Authenticated successfully');
    
    // Test with will_bid=yes
    console.log('\n🧪 Testing will_bid=yes filter...');
    const response = await fetch('http://localhost:3001/api/projects/leads?will_bid=yes', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    
    const data = await response.json();
    console.log(`📊 Returned ${data.data.length} projects`);
    if (data.data.length > 0) {
      console.log('Sample:', data.data[0].submissionState);
    }
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

testWillBidFilter();
