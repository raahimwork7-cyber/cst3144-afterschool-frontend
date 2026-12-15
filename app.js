// Vue 3 app (loaded from the CDN in index.html)
const app = Vue.createApp({
  data() {
    return {
      siteName: 'After School Classes',

      // Update to your Render URL once deployed (e.g. 'https://your-service.onrender.com')
      apiUrl: 'https://m00999922-after-school.onrender.com',

      // Loaded dynamically from Express GET /lessons -> MongoDB Atlas
      lessons: [],
      isLoadingLessons: true,
      lessonLoadError: '',

      // Sorting choices (bound to the two dropdowns with v-model)
      sortBy: 'topic',
      sortOrder: 'asc',

      // Cart: one entry per space added, storing the lesson's id (_id or id)
      cart: [],

      // Which page is showing
      showCart: false,

      // Checkout form
      name: '',
      phone: '',
      orderMessage: '',
      isSubmitting: false
    };
  },

  created() {
    this.fetchLessons();
  },

  computed: {
    sortedLessons() {
      const list = [...this.lessons];
      const key = this.sortBy;

      list.sort((a, b) => {
        let result;
        if (key === 'price' || key === 'space') {
          result = Number(a[key]) - Number(b[key]);
        } else {
          result = String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
        }
        return this.sortOrder === 'asc' ? result : -result;
      });

      return list;
    },

    cartItems() {
      const items = [];
      for (const id of this.cart) {
        const existing = items.find(item => item.lesson && item.lesson.id === id);
        if (existing) {
          existing.quantity++;
        } else {
          const foundLesson = this.lessons.find(l => l.id === id);
          if (foundLesson) {
            items.push({ lesson: foundLesson, quantity: 1 });
          }
        }
      }
      return items;
    },

    total() {
      return this.cartItems.reduce((sum, item) => sum + Number(item.lesson.price) * item.quantity, 0);
    },

    isNameValid() {
      return /^[A-Za-z]+(?: [A-Za-z]+)*$/.test(this.name.trim());
    },
    isPhoneValid() {
      return /^[0-9]+$/.test(this.phone.trim());
    },
    canCheckout() {
      return this.isNameValid && this.isPhoneValid && this.cart.length > 0 && !this.isSubmitting;
    }
  },

  methods: {
    fetchLessons() {
      this.isLoadingLessons = true;
      this.lessonLoadError = '';

      return fetch(`${this.apiUrl}/lessons`)
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} while loading lessons`);
          }
          return response.json();
        })
        .then(data => {
          if (!Array.isArray(data)) {
            throw new Error('Expected the lessons response to be an array');
          }
          this.lessons = data.map((lesson, index) => ({
            ...lesson,
            // Prefer MongoDB _id so PUT /lessons/:id matches ObjectId(id)
            id: lesson._id ? String(lesson._id) : String(lesson.id ?? index + 1),
            price: Number(lesson.price),
            space: Number(lesson.space)
          }));
        })
        .catch(error => {
          console.error('Failed to fetch lessons:', error);
          this.lessons = [];
          this.lessonLoadError = 'Could not load lessons from the server. Please try again.';
        })
        .finally(() => {
          this.isLoadingLessons = false;
        });
    },

    addToCart(lesson) {
      if (lesson.space > 0) {
        lesson.space--;
        this.cart.push(lesson.id);
      }
    },

    removeFromCart(lesson) {
      const index = this.cart.indexOf(lesson.id);
      if (index !== -1) {
        this.cart.splice(index, 1);
        lesson.space++;
      }
      if (this.cart.length === 0) {
        this.showCart = false;
      }
    },

    toggleCart() {
      this.showCart = !this.showCart;
      this.orderMessage = '';
    },

    checkout() {
      if (!this.canCheckout) return;

      this.isSubmitting = true;
      const customerName = this.name.trim();
      const customerPhone = this.phone.trim();
      const spacesBookedTotal = this.cart.length;

      const orderPayload = {
        name: customerName,
        phone: customerPhone,
        lessonIds: [...this.cart],
        space: spacesBookedTotal
      };

      fetch(`${this.apiUrl}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload)
      })
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} while submitting order`);
          }
          return response.json();
        })
        .then(() => {
          const updateRequests = this.cartItems.map(item =>
            fetch(`${this.apiUrl}/lessons/${item.lesson.id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ space: item.lesson.space })
            }).then(res => {
              if (!res.ok) {
                throw new Error(`HTTP ${res.status} while updating lesson ${item.lesson.id}`);
              }
              return res.json();
            })
          );
          return Promise.all(updateRequests);
        })
        .then(() => {
          this.orderMessage = `Thank you ${customerName}, your order has been submitted.`;
          this.cart = [];
          this.name = '';
          this.phone = '';
        })
        .catch(error => {
          console.error('Checkout error:', error);
          this.orderMessage = 'There was a problem submitting your order. Please try again.';
        })
        .finally(() => {
          this.isSubmitting = false;
        });
    },

    backToLessons() {
      this.showCart = false;
      this.orderMessage = '';
    }
  }
});

app.mount('#app');