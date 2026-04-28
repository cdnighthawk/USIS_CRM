// Quick test for estimates endpoint
import fetch from 'node-fetch';

async function testEstimatesEndpoint() {
  try {
    console.log('🧪 Testing estimates endpoint...\n');
    
    const response = await fetch('http://localhost:3001/api/estimates');
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    const data = await response.json();
    
    console.log(`✅ Response status: ${response.status}`);
    console.log(`📊 Success: ${data.success}`);
    console.log(`📝 Found ${data.data?.length || 0} estimates`);
    
    if (data.data && data.data.length > 0) {
      console.log('\n🏗️ Sample estimates:');
      data.data.slice(0, 3).forEach((estimate, index) => {
        console.log(`\n${index + 1}. ${estimate.projectName}`);
        console.log(`   Client: ${estimate.clientName || 'N/A'}`);
        console.log(`   Status: ${estimate.status}`);
        console.log(`   Location: ${estimate.locationCity || 'N/A'}, ${estimate.locationState || 'N/A'}`);
        console.log(`   Amount: $${estimate.estimatedValue || 0}`);
      });
    }
    
  } catch (error) {
    console.error('❌ Error testing estimates endpoint:', error.message);
  }
}

testEstimatesEndpoint();
