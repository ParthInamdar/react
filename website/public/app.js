// API Configuration
const API_BASE = 'http://localhost:3000/api';

// State Management
let currentUser = null;
let weeklyChart = null;

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    checkExistingUser();
    setupNotifications();
});

// Check for existing user in localStorage
function checkExistingUser() {
    const savedUsername = localStorage.getItem('hydroflow_username');
    if (savedUsername) {
        fetchUserData(savedUsername);
    }
}

// Fetch user data and load dashboard
async function fetchUserData(username) {
    try {
        const response = await fetch(`${API_BASE}/users/${username}`);
        if (response.ok) {
            currentUser = await response.json();
            loadDashboard();
        }
    } catch (error) {
        console.error('Error fetching user data:', error);
    }
}

// Initialize User Profile
async function initializeProfile() {
    const username = document.getElementById('username').value.trim();
    const weight = parseFloat(document.getElementById('weight').value);
    const activity = document.getElementById('activity').value;

    if (!username || !weight) {
        showToast('Please fill in all fields', 'error');
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/users`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, weight, activity_level: activity })
        });

        if (response.ok) {
            currentUser = await response.json();
            localStorage.setItem('hydroflow_username', username);
            loadDashboard();
            showToast('Profile initialized successfully!', 'success');
        }
    } catch (error) {
        console.error('Error initializing profile:', error);
        showToast('Error initializing profile', 'error');
    }
}

// Load Dashboard
function loadDashboard() {
    document.getElementById('setupSection').style.display = 'none';
    document.getElementById('dashboardSection').style.display = 'block';
    document.getElementById('usernameDisplay').textContent = currentUser.username;

    loadTodayData();
    loadStreak();
    loadAchievements();
    loadWeeklyData();
}

// Load Today's Hydration Data
async function loadTodayData() {
    try {
        const response = await fetch(`${API_BASE}/hydration/${currentUser.username}/today`);
        const data = await response.json();

        updateStats(data);
        updateWaterGlass(data.percentage);
        updateHistory(data.logs);
    } catch (error) {
        console.error('Error loading today\'s data:', error);
    }
}

// Update Statistics Display
function updateStats(data) {
    document.getElementById('dailyGoal').textContent = data.dailyGoal;
    document.getElementById('currentIntake').textContent = data.totalIntake;
    document.getElementById('remaining').textContent = data.remaining;
    document.getElementById('percentage').textContent = data.percentage + '%';
}

// Update Water Glass Visualization
function updateWaterGlass(percentage) {
    const waterFill = document.getElementById('waterFill');
    waterFill.style.height = percentage + '%';

    // Change color based on progress
    if (percentage >= 100) {
        waterFill.style.background = 'linear-gradient(to top, #00ff88, #00cc6a)';
    } else if (percentage >= 75) {
        waterFill.style.background = 'linear-gradient(to top, #00f5ff, #0099cc)';
    } else if (percentage >= 50) {
        waterFill.style.background = 'linear-gradient(to top, #7b2cbf, #5a1a8f)';
    } else {
        waterFill.style.background = 'linear-gradient(to top, #ff006e, #cc0058)';
    }
}

// Update History List
function updateHistory(logs) {
    const historyList = document.getElementById('historyList');
    
    if (logs.length === 0) {
        historyList.innerHTML = '<p class="empty-state">No water logged yet today</p>';
        return;
    }

    historyList.innerHTML = logs.map(log => `
        <div class="history-item">
            <span class="history-time">${formatTime(log.timestamp)}</span>
            <span class="history-amount">+${log.amount}ml</span>
        </div>
    `).join('');
}

// Format timestamp
function formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Add Water
async function addWater(amount) {
    try {
        const response = await fetch(`${API_BASE}/hydration`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: currentUser.username, amount })
        });

        if (response.ok) {
            loadTodayData();
            loadStreak();
            loadAchievements();
            showToast(`+${amount}ml added! 💧`, 'success');
            triggerConfetti();
        }
    } catch (error) {
        console.error('Error adding water:', error);
        showToast('Error adding water', 'error');
    }
}

// Add Custom Water Amount
function addCustomWater() {
    const amount = parseInt(document.getElementById('customAmount').value);
    if (!amount || amount <= 0) {
        showToast('Please enter a valid amount', 'error');
        return;
    }
    addWater(amount);
    document.getElementById('customAmount').value = '';
}

// Load Streak Data
async function loadStreak() {
    try {
        const response = await fetch(`${API_BASE}/streak/${currentUser.username}`);
        const streak = await response.json();

        document.getElementById('currentStreak').textContent = streak.current_streak || 0;
        document.getElementById('longestStreak').textContent = streak.longest_streak || 0;
    } catch (error) {
        console.error('Error loading streak:', error);
    }
}

// Load Achievements
async function loadAchievements() {
    try {
        const response = await fetch(`${API_BASE}/achievements/${currentUser.username}`);
        const achievements = await response.json();

        updateAchievementDisplay(achievements);
    } catch (error) {
        console.error('Error loading achievements:', error);
    }
}

// Update Achievement Display
function updateAchievementDisplay(achievements) {
    const achievementTypes = achievements.map(a => a.achievement_type);
    const achievementElements = document.querySelectorAll('.achievement');

    achievementElements.forEach((element, index) => {
        const achievementNames = ['first_sip', 'daily_goal', 'milestone_1000', 'milestone_2000', 'streak_3', 'streak_7'];
        
        if (achievementTypes.includes(achievementNames[index])) {
            element.classList.remove('locked');
        }
    });
}

// Load Weekly Data
async function loadWeeklyData() {
    try {
        const response = await fetch(`${API_BASE}/hydration/${currentUser.username}/weekly`);
        const data = await response.json();

        updateWeeklyChart(data);
    } catch (error) {
        console.error('Error loading weekly data:', error);
    }
}

// Update Weekly Chart
function updateWeeklyChart(data) {
    const ctx = document.getElementById('weeklyChart').getContext('2d');
    
    // Destroy existing chart if it exists
    if (weeklyChart) {
        weeklyChart.destroy();
    }

    const labels = [];
    const values = [];
    const last7Days = [];

    // Generate last 7 days labels
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        last7Days.push(date.toISOString().split('T')[0]);
        labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));
    }

    // Fill values from API data
    last7Days.forEach(day => {
        const dayData = data.weeklyData.find(d => d.date === day);
        values.push(dayData ? dayData.total : 0);
    });

    weeklyChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Water Intake (ml)',
                data: values,
                backgroundColor: values.map(v => 
                    v >= data.dailyGoal ? 'rgba(0, 255, 136, 0.7)' : 'rgba(0, 245, 255, 0.7)'
                ),
                borderColor: values.map(v => 
                    v >= data.dailyGoal ? '#00ff88' : '#00f5ff'
                ),
                borderWidth: 2,
                borderRadius: 8,
                borderSkipped: false,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(20, 20, 30, 0.9)',
                    titleColor: '#00f5ff',
                    bodyColor: '#ffffff',
                    borderColor: '#00f5ff',
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 12
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(0, 245, 255, 0.1)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#a0a0a0',
                        font: {
                            family: 'Rajdhani'
                        }
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#a0a0a0',
                        font: {
                            family: 'Rajdhani'
                        }
                    }
                }
            },
            animation: {
                duration: 2000,
                easing: 'easeOutBounce'
            }
        }
    });

    // Add goal line
    const goalLine = {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Daily Goal',
                data: Array(7).fill(data.dailyGoal),
                borderColor: '#ff006e',
                borderWidth: 2,
                borderDash: [5, 5],
                pointRadius: 0,
                fill: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(0, 245, 255, 0.1)',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#a0a0a0'
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#a0a0a0'
                    }
                }
            }
        }
    };
}

// Reset Day
async function resetDay() {
    if (!confirm('Are you sure you want to reset today\'s progress?')) {
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/reset/${currentUser.username}`, {
            method: 'POST'
        });

        if (response.ok) {
            loadTodayData();
            showToast('Day reset successfully', 'success');
        }
    } catch (error) {
        console.error('Error resetting day:', error);
        showToast('Error resetting day', 'error');
    }
}

// Export Data
function exportData() {
    const data = {
        username: currentUser.username,
        weight: currentUser.weight,
        activity_level: currentUser.activity_level,
        daily_goal: currentUser.daily_goal,
        export_date: new Date().toISOString()
    };

    const dataStr = JSON.stringify(data, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    
    const link = document.createElement('a');
    link.href = url;
    link.download = `hydroflow_export_${currentUser.username}_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    
    URL.revokeObjectURL(url);
    showToast('Data exported successfully!', 'success');
}

// Show Settings
function showSettings() {
    document.getElementById('dashboardSection').style.display = 'none';
    document.getElementById('setupSection').style.display = 'block';
    
    // Pre-fill existing data
    document.getElementById('username').value = currentUser.username;
    document.getElementById('weight').value = currentUser.weight;
    document.getElementById('activity').value = currentUser.activity_level;
}

// Show Toast Notification
function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    const toastIcon = toast.querySelector('.toast-icon');
    const toastMessage = toast.querySelector('.toast-message');

    toastIcon.textContent = type === 'success' ? '✅' : '❌';
    toastMessage.textContent = message;
    toast.style.borderColor = type === 'success' ? 'var(--success)' : 'var(--danger)';

    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

// Setup Notifications
function setupNotifications() {
    if ('Notification' in window) {
        Notification.requestPermission().then(permission => {
            if (permission === 'granted') {
                scheduleReminders();
            }
        });
    }
}

// Schedule Drink Reminders
function scheduleReminders() {
    // Check every hour if user needs a reminder
    setInterval(() => {
        const now = new Date();
        const hours = now.getHours();
        
        // Remind during waking hours (8 AM - 10 PM)
        if (hours >= 8 && hours <= 22) {
            checkAndRemind();
        }
    }, 3600000); // Check every hour
}

// Check and Send Reminder
async function checkAndRemind() {
    if (!currentUser) return;

    try {
        const response = await fetch(`${API_BASE}/hydration/${currentUser.username}/today`);
        const data = await response.json();

        // Remind if less than 50% of goal and it's been more than 2 hours since last log
        if (data.percentage < 50 && data.logs.length > 0) {
            const lastLog = new Date(data.logs[0].timestamp);
            const hoursSinceLastLog = (new Date() - lastLog) / (1000 * 60 * 60);

            if (hoursSinceLastLog >= 2) {
                sendNotification('Time to hydrate! 💧', 'You haven\'t logged water in over 2 hours. Stay hydrated!');
            }
        }
    } catch (error) {
        console.error('Error checking reminder:', error);
    }
}

// Send Browser Notification
function sendNotification(title, body) {
    if (Notification.permission === 'granted') {
        new Notification(title, {
            body: body,
            icon: '💧'
        });
    }
}

// Trigger Confetti Effect
function triggerConfetti() {
    const colors = ['#00f5ff', '#7b2cbf', '#ff006e', '#00ff88'];
    
    for (let i = 0; i < 50; i++) {
        createConfetti(colors[Math.floor(Math.random() * colors.length)]);
    }
}

// Create Single Confetti Particle
function createConfetti(color) {
    const confetti = document.createElement('div');
    confetti.style.cssText = `
        position: fixed;
        width: 10px;
        height: 10px;
        background: ${color};
        top: 50%;
        left: 50%;
        pointer-events: none;
        z-index: 9999;
        border-radius: 2px;
    `;
    
    document.body.appendChild(confetti);

    const angle = Math.random() * Math.PI * 2;
    const velocity = 5 + Math.random() * 10;
    const vx = Math.cos(angle) * velocity;
    const vy = Math.sin(angle) * velocity - 10;
    
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let rotation = Math.random() * 360;
    
    const animate = () => {
        x += vx;
        y += vy + 2; // gravity
        rotation += 10;
        
        confetti.style.transform = `translate(${x - window.innerWidth / 2}px, ${y - window.innerHeight / 2}px) rotate(${rotation}deg)`;
        confetti.style.opacity = Math.max(0, 1 - (y / window.innerHeight));
        
        if (y < window.innerHeight) {
            requestAnimationFrame(animate);
        } else {
            confetti.remove();
        }
    };
    
    requestAnimationFrame(animate);
}

// Keyboard Shortcuts
document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
        switch(e.key) {
            case '1':
                e.preventDefault();
                addWater(150);
                break;
            case '2':
                e.preventDefault();
                addWater(250);
                break;
            case '3':
                e.preventDefault();
                addWater(500);
                break;
        }
    }
});

// Auto-refresh data every 30 seconds
setInterval(() => {
    if (currentUser) {
        loadTodayData();
    }
}, 30000);
