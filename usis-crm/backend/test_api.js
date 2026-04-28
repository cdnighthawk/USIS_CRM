async function testAPI() {
  try {
    // First, get an auth token
    const authResponse = await fetch('http://localhost:3001/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        username: 'admin',
        password: 'admin123'
      })
    });
    
    const authData = await authResponse.json();
    console.log('🔐 Auth response:', authData);
    
    if (!authData.success) {
      console.error('❌ Authentication failed');
      return;
    }
    
    const token = authData.data.token;
    console.log('✅ Got auth token:', token.substring(0, 20) + '...');
    
    // Test the leads endpoint with different will_bid filters
    const testCases = [
      { filter: '', description: 'All leads' },
      { filter: '?will_bid=yes', description: 'Will bid YES' },
      { filter: '?will_bid=no', description: 'Will bid NO' },
      { filter: '?will_bid=maybe', description: 'Will bid MAYBE' }
    ];
    
    for (const testCase of testCases) {
      console.log(`\n📊 Testing: ${testCase.description}`);
      
      const response = await fetch(`http://localhost:3001/api/projects/leads${testCase.filter}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      
      const data = await response.json();
      
      if (data.success) {
        console.log(`   ✅ Found ${data.data.length} projects`);
        if (data.data.length > 0) {
          // Show first project's submission_state
          console.log(`   📋 Sample submission_state: ${data.data[0].submission_state || 'NULL'}`);
        }
      } else {
        console.log(`   ❌ Error: ${data.message}`);
      }
    }
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

testAPI();
