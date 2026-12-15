import { createApp } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import "./style.css";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: () => import("./pages/Visitor.vue") },
    // Pixi only loads on this route, so the visitor bundle stays small.
    { path: "/display", component: () => import("./pages/Display.vue") },
  ],
});

createApp(App).use(router).mount("#app");
